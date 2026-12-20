import type {
  JiraConnectionConfig,
  JiraIssue,
  JiraSearchResponse,
} from "@/lib/jira/types";

function authHeader(config: JiraConnectionConfig) {
  const token = Buffer.from(`${config.email}:${config.apiToken}`).toString("base64");
  return `Basic ${token}`;
}

function baseIssueFields(config: JiraConnectionConfig) {
  const fields = [
    "summary",
    "description",
    "status",
    "assignee",
    "duedate",
    "parent",
    "issuetype",
    "created",
    "updated",
    "priority",
  ];
  if (config.progressFieldId) {
    fields.push(config.progressFieldId);
  }
  if (config.targetDateFieldId) {
    fields.push(config.targetDateFieldId);
  }
  return fields;
}

async function jiraRequest<T>(
  config: JiraConnectionConfig,
  path: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(`${config.baseUrl}${path}`, {
    ...init,
    headers: {
      Accept: "application/json",
      Authorization: authHeader(config),
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Jira request failed (${response.status}): ${body.slice(0, 300)}`);
  }

  return response.json() as Promise<T>;
}

interface JiraFieldDescriptor {
  id: string;
  name?: string;
  key?: string;
  clauseNames?: string[];
}

let epicLinkFieldCache = new Map<string, string | null>();
let targetEndFieldCache = new Map<string, string | null>();

/** Resolve the company-managed "Epic Link" custom field id for a Jira site. */
export async function resolveEpicLinkFieldId(
  config: JiraConnectionConfig,
): Promise<string | null> {
  const cached = epicLinkFieldCache.get(config.baseUrl);
  if (cached !== undefined) return cached;

  const fields = await jiraRequest<JiraFieldDescriptor[]>(config, "/rest/api/3/field");
  const match = fields.find((field) => {
    const name = (field.name ?? "").toLowerCase();
    const key = field.key ?? "";
    const clauses = field.clauseNames ?? [];
    return name === "epic link"
      || key === "com.pyxis.greenhopper.jira:gh-epic-link"
      || clauses.some((clause) => clause.toLowerCase() === "epic link");
  });

  const fieldId = match?.id ?? null;
  epicLinkFieldCache.set(config.baseUrl, fieldId);
  return fieldId;
}

/**
 * Resolve Advanced Roadmaps / planning "Target end" custom field when present.
 * Falls back to null so callers can use the standard Due Date field.
 */
export async function resolveTargetEndFieldId(
  config: JiraConnectionConfig,
): Promise<string | null> {
  if (config.targetDateFieldId) return config.targetDateFieldId;

  const cached = targetEndFieldCache.get(config.baseUrl);
  if (cached !== undefined) return cached;

  const fields = await jiraRequest<JiraFieldDescriptor[]>(config, "/rest/api/3/field");
  const match = fields.find((field) => {
    const name = (field.name ?? "").toLowerCase().trim();
    const clauses = (field.clauseNames ?? []).map((clause) => clause.toLowerCase());
    return name === "target end"
      || name === "target end date"
      || name === "target date"
      || clauses.includes("target end")
      || clauses.includes("target end date");
  });

  const fieldId = match?.id ?? null;
  targetEndFieldCache.set(config.baseUrl, fieldId);
  return fieldId;
}

/** Test helper — clears the Epic Link / Target end field caches. */
export function clearEpicLinkFieldCache() {
  epicLinkFieldCache = new Map();
  targetEndFieldCache = new Map();
}

function issueFields(
  config: JiraConnectionConfig,
  epicLinkFieldId?: string | null,
  targetEndFieldId?: string | null,
) {
  const fields = baseIssueFields(config);
  if (epicLinkFieldId) fields.push(epicLinkFieldId);
  if (targetEndFieldId && !fields.includes(targetEndFieldId)) {
    fields.push(targetEndFieldId);
  }
  return fields;
}

async function resolveIssueFieldIds(config: JiraConnectionConfig) {
  const [epicLinkFieldId, targetEndFieldId] = await Promise.all([
    resolveEpicLinkFieldId(config),
    resolveTargetEndFieldId(config),
  ]);
  return { epicLinkFieldId, targetEndFieldId };
}

export async function searchJiraIssues(config: JiraConnectionConfig): Promise<JiraIssue[]> {
  const { epicLinkFieldId, targetEndFieldId } = await resolveIssueFieldIds(config);
  const fields = issueFields(config, epicLinkFieldId, targetEndFieldId);
  const issues: JiraIssue[] = [];
  let nextPageToken: string | undefined;

  do {
    const body: Record<string, unknown> = {
      jql: config.jql,
      maxResults: 1000,
      fields,
    };
    if (nextPageToken) {
      body.nextPageToken = nextPageToken;
    }

    const page = await jiraRequest<JiraSearchResponse>(
      config,
      "/rest/api/3/search/jql",
      {
        method: "POST",
        body: JSON.stringify(body),
      },
    );
    issues.push(...(page.issues ?? []));
    nextPageToken = page.isLast === true ? undefined : page.nextPageToken;
  } while (nextPageToken);

  return issues;
}

export async function fetchJiraIssue(
  config: JiraConnectionConfig,
  issueKey: string,
): Promise<JiraIssue> {
  const { epicLinkFieldId, targetEndFieldId } = await resolveIssueFieldIds(config);
  const params = new URLSearchParams({
    fields: issueFields(config, epicLinkFieldId, targetEndFieldId).join(","),
  });
  return jiraRequest<JiraIssue>(
    config,
    `/rest/api/3/issue/${encodeURIComponent(issueKey)}?${params.toString()}`,
  );
}

export function jiraIssueUrl(config: JiraConnectionConfig, issueKey: string) {
  return `${config.baseUrl}/browse/${issueKey}`;
}

export function projectKeyFromJql(jql: string): string | null {
  const match = jql.match(/project\s*=\s*"?([A-Za-z][A-Za-z0-9_]+)"?/i);
  return match?.[1] ?? null;
}

interface JiraBoardPage {
  values?: Array<{ id: number; type?: string }>;
}

/** Team-managed boards are typed "simple" even when the board uses sprints. */
export function pickSprintBoard(
  boards: Array<{ id: number; type?: string }>,
): { id: number; type?: string } | null {
  return boards.find((board) => board.type === "scrum")
    ?? boards.find((board) => board.type === "simple")
    ?? null;
}

interface JiraSprintPage {
  values?: Array<{ id: number }>;
  isLast?: boolean;
}

interface JiraSprintIssuePage {
  issues?: Array<{ key: string }>;
  total?: number;
}

/** Issue keys currently on the project's active Scrum sprint. */
export async function fetchActiveSprintIssueKeys(
  config: JiraConnectionConfig,
  projectKey: string,
): Promise<Set<string>> {
  const boards = await jiraRequest<JiraBoardPage>(
    config,
    `/rest/agile/1.0/board?projectKeyOrId=${encodeURIComponent(projectKey)}`,
  );
  const board = pickSprintBoard(boards.values ?? []);
  if (!board) {
    throw new Error(`No Scrum board found for project ${projectKey}.`);
  }

  const keys = new Set<string>();
  let sprintStart = 0;
  for (;;) {
    const sprints = await jiraRequest<JiraSprintPage>(
      config,
      `/rest/agile/1.0/board/${board.id}/sprint?state=active&startAt=${sprintStart}&maxResults=50`,
    );
    const active = sprints.values ?? [];
    for (const sprint of active) {
      let issueStart = 0;
      for (;;) {
        const page = await jiraRequest<JiraSprintIssuePage>(
          config,
          `/rest/agile/1.0/sprint/${sprint.id}/issue?startAt=${issueStart}&maxResults=50&fields=summary`,
        );
        const issues = page.issues ?? [];
        for (const issue of issues) keys.add(issue.key);
        issueStart += issues.length;
        if (issues.length < 50 || (page.total !== undefined && issueStart >= page.total)) break;
      }
    }
    sprintStart += active.length;
    if (sprints.isLast !== false || active.length < 50) break;
  }
  return keys;
}
