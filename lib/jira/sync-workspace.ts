import { issuesVisibleOnActiveSprint } from "@/lib/jira/active-sprint";
import {
  fetchActiveSprintIssueKeys,
  fetchJiraIssue,
  projectKeyFromJql,
  resolveEpicLinkFieldId,
  resolveTargetEndFieldId,
  searchJiraIssues,
} from "@/lib/jira/client";
import { ensureJiraNamedStatuses, removeUnusedSeedStatuses } from "@/lib/jira/ensure-statuses";
import { partitionMappedIssues } from "@/lib/jira/hierarchy";
import type { JiraConnectionConfig, JiraIssue } from "@/lib/jira/types";
import { mapJiraIssue } from "@/lib/jira/map-issue";
import { createServiceClient } from "@/lib/supabase/service";
import type { Tables } from "@/types/database";

interface SyncResult {
  workspaceSlug: string;
  fetched: number;
  imported: number;
  updated: number;
  deleted: number;
  skipped: number;
  jiraBaseUrl: string;
  jql: string;
}

type WorkItemRow = Tables<"work_items">;

function sameWorkItem(existing: WorkItemRow, next: {
  title: string;
  description: string | null;
  status_id: string;
  priority: string;
  progress: number;
  start_date: string | null;
  end_date: string | null;
  assignee: string | null;
  parent_id: string | null;
  sort_order: number;
  jira_updated_at: string | null;
}) {
  return existing.title === next.title
    && (existing.description ?? "") === (next.description ?? "")
    && existing.status_id === next.status_id
    && existing.priority === next.priority
    && existing.progress === next.progress
    && (existing.start_date ?? null) === next.start_date
    && (existing.end_date ?? null) === next.end_date
    && (existing.assignee ?? null) === next.assignee
    && (existing.parent_id ?? null) === next.parent_id
    && existing.sort_order === next.sort_order
    && (existing.jira_updated_at ?? null) === next.jira_updated_at;
}

async function loadWorkspaceContext(workspaceSlug: string) {
  const supabase = createServiceClient();

  const { data: workspace, error: workspaceError } = await supabase
    .from("workspaces")
    .select("id, slug")
    .eq("slug", workspaceSlug)
    .maybeSingle();

  if (workspaceError) throw new Error(workspaceError.message);
  if (!workspace) throw new Error(`Workspace not found: ${workspaceSlug}`);

  const { data: statuses, error: statusesError } = await supabase
    .from("statuses")
    .select("id, name, reporting_category, sort_order, color")
    .eq("workspace_id", workspace.id)
    .order("sort_order", { ascending: true });

  if (statusesError) throw new Error(statusesError.message);
  if (!statuses?.length) throw new Error(`No statuses configured for ${workspaceSlug}`);

  return {
    supabase,
    workspace,
    statuses,
  };
}

async function beginJiraSync(supabase: ReturnType<typeof createServiceClient>) {
  const { error } = await supabase.rpc("begin_jira_sync_batch");
  if (error) {
    console.warn("begin_jira_sync_batch failed:", error.message);
  }
}

export async function syncWorkspaceFromJira(
  config: JiraConnectionConfig,
  options?: { issueKey?: string },
): Promise<SyncResult> {
  const { supabase, workspace, statuses } = await loadWorkspaceContext(config.workspaceSlug);
  const [epicLinkFieldId, targetEndFieldId] = await Promise.all([
    resolveEpicLinkFieldId(config),
    resolveTargetEndFieldId(config),
  ]);
  let issues: JiraIssue[] = options?.issueKey
    ? [await fetchJiraIssue(config, options.issueKey)]
    : await searchJiraIssues(config);

  // Webhook/single-issue sync: also fetch the parent so hierarchy can resolve.
  if (options?.issueKey && issues[0]) {
    const mappedParentKey =
      issues[0].fields.parent?.key
      || (epicLinkFieldId && typeof issues[0].fields[epicLinkFieldId] === "string"
        ? String(issues[0].fields[epicLinkFieldId])
        : null);
    if (mappedParentKey && !issues.some((issue) => issue.key === mappedParentKey)) {
      try {
        issues = [await fetchJiraIssue(config, mappedParentKey), ...issues];
      } catch (error) {
        console.warn(
          `Could not fetch Jira parent ${mappedParentKey} for ${options.issueKey}:`,
          error instanceof Error ? error.message : error,
        );
      }
    }
  }

  // Dev Ops is a Scrum board: only the active sprint is visible, including its subtasks.
  if (config.workspaceSlug === "development-operations") {
    const projectKey = projectKeyFromJql(config.jql);
    if (!projectKey) {
      throw new Error("Dev Ops Jira query must name a project, for example project = SCRUM.");
    }
    const sprintIssueKeys = await fetchActiveSprintIssueKeys(config, projectKey);
    const visible = issuesVisibleOnActiveSprint(issues, sprintIssueKeys);
    if (options?.issueKey && !visible.some((issue) => issue.key === options.issueKey)) {
      await beginJiraSync(supabase);
      const { data: existing } = await supabase
        .from("work_items")
        .select("id")
        .eq("workspace_id", workspace.id)
        .eq("jira_issue_key", options.issueKey)
        .maybeSingle();
      if (existing) {
        const { error } = await supabase.from("work_items").delete().eq("id", existing.id);
        if (error) throw new Error(error.message);
      }
      return {
        workspaceSlug: config.workspaceSlug,
        fetched: 0,
        imported: 0,
        updated: 0,
        deleted: existing ? 1 : 0,
        skipped: 0,
        jiraBaseUrl: config.baseUrl,
        jql: config.jql,
      };
    }
    issues = visible;
  }

  await beginJiraSync(supabase);

  const mapped = issues.map((issue) =>
    mapJiraIssue(issue, config, { epicLinkFieldId, targetEndFieldId }),
  );
  const statusByJiraName = await ensureJiraNamedStatuses(
    supabase,
    workspace.id,
    config.workspaceSlug,
    statuses,
    mapped,
  );

  function resolveStatusId(jiraStatusName: string) {
    const statusId = statusByJiraName.get(jiraStatusName.trim().toLowerCase());
    if (!statusId) {
      throw new Error(`Missing dashboard status for Jira status "${jiraStatusName}"`);
    }
    return statusId;
  }

  const { projects: topLevel, children: nestedChildren } = partitionMappedIssues(mapped);

  const { data: existingItems, error: existingError } = await supabase
    .from("work_items")
    .select("*")
    .eq("workspace_id", workspace.id);

  if (existingError) throw new Error(existingError.message);

  const existingByJiraId = new Map(
    (existingItems ?? [])
      .filter((item) => item.jira_issue_id)
      .map((item) => [item.jira_issue_id as string, item]),
  );

  let imported = 0;
  let updated = 0;
  let skipped = 0;
  const seenJiraIds = new Set<string>();
  const jiraIdToWorkItemId = new Map<string, string>(
    [...existingByJiraId.entries()].map(([jiraId, item]) => [jiraId, item.id]),
  );

  const nextSortByParent = new Map<string, number>();
  function parentKey(parentId: string | null) {
    return parentId ?? "__root__";
  }
  for (const item of existingItems ?? []) {
    const key = parentKey(item.parent_id);
    const current = nextSortByParent.get(key) ?? 0;
    nextSortByParent.set(key, Math.max(current, item.sort_order + 1));
  }
  function allocateSortOrder(parentId: string | null, existing?: WorkItemRow) {
    if (existing && (existing.parent_id ?? null) === parentId) {
      return existing.sort_order;
    }
    const key = parentKey(parentId);
    const next = nextSortByParent.get(key) ?? 0;
    nextSortByParent.set(key, next + 1);
    return next;
  }

  async function upsertIssue(
    issue: ReturnType<typeof mapJiraIssue>,
    parentId: string | null,
  ) {
    seenJiraIds.add(issue.jiraIssueId);
    const existing = existingByJiraId.get(issue.jiraIssueId);
    // Never blank out a stored target date when Jira returns no due/target end.
    const endDate = issue.endDate ?? existing?.end_date ?? null;
    const payload = {
      workspace_id: workspace.id,
      parent_id: parentId,
      title: issue.title,
      description: issue.description || null,
      status_id: resolveStatusId(issue.jiraStatusName),
      priority: issue.priority,
      progress: issue.progress,
      start_date: issue.startDate,
      end_date: endDate,
      assignee: issue.assignee,
      sort_order: allocateSortOrder(parentId, existing),
      sync_source: "jira" as const,
      jira_issue_id: issue.jiraIssueId,
      jira_issue_key: issue.jiraIssueKey,
      jira_updated_at: issue.jiraUpdatedAt,
    };

    if (!existing) {
      const { data, error } = await supabase
        .from("work_items")
        .insert(payload)
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      jiraIdToWorkItemId.set(issue.jiraIssueId, data.id);
      existingByJiraId.set(issue.jiraIssueId, { ...payload, id: data.id } as WorkItemRow);
      imported += 1;
      return;
    }

    jiraIdToWorkItemId.set(issue.jiraIssueId, existing.id);
    if (sameWorkItem(existing, payload)) {
      skipped += 1;
      return;
    }

    const { error } = await supabase
      .from("work_items")
      .update(payload)
      .eq("id", existing.id);
    if (error) throw new Error(error.message);
    existingByJiraId.set(issue.jiraIssueId, { ...existing, ...payload });
    updated += 1;
  }

  for (const issue of topLevel) {
    await upsertIssue(issue, null);
  }

  for (const { issue, parentJiraIssueId } of nestedChildren) {
    const parentWorkItemId = jiraIdToWorkItemId.get(parentJiraIssueId);
    if (!parentWorkItemId) {
      // Keep the ticket visible as a root rather than skipping (which also
      // left it out of seenJiraIds and caused stale deletion on full sync).
      await upsertIssue(issue, null);
      continue;
    }
    await upsertIssue(issue, parentWorkItemId);
  }

  let deleted = 0;
  if (!options?.issueKey) {
    const stale = (existingItems ?? []).filter(
      (item) => item.sync_source === "jira"
        && item.jira_issue_id
        && !seenJiraIds.has(item.jira_issue_id),
    );
    if (stale.length) {
      const { error } = await supabase
        .from("work_items")
        .delete()
        .in("id", stale.map((item) => item.id));
      if (error) throw new Error(error.message);
      deleted = stale.length;
    }

    // Only prune seed statuses after a sync that actually produced Jira statuses.
    if (mapped.length > 0) {
      await removeUnusedSeedStatuses(
        supabase,
        workspace.id,
        new Set(statusByJiraName.values()),
      );
    }
  }

  const { error: settingsError } = await supabase
    .from("workspace_jira_settings")
    .upsert({
      workspace_id: workspace.id,
      enabled: true,
      last_synced_at: new Date().toISOString(),
      last_sync_error: null,
      last_sync_issue_count: mapped.length,
    });

  if (settingsError) throw new Error(settingsError.message);

  return {
    workspaceSlug: config.workspaceSlug,
    fetched: mapped.length,
    imported,
    updated,
    deleted,
    skipped,
    jiraBaseUrl: config.baseUrl,
    jql: config.jql,
  };
}
