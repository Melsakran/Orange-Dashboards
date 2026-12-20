import { describe, expect, it } from "vitest";
import { issuesVisibleOnActiveSprint } from "@/lib/jira/active-sprint";
import { pickSprintBoard, projectKeyFromJql } from "@/lib/jira/client";
import { getJiraConnectionForSlug, isJiraWorkspaceSlug } from "@/lib/jira/config";
import { partitionMappedIssues } from "@/lib/jira/hierarchy";
import { mapJiraIssue } from "@/lib/jira/map-issue";
import { inferReportingCategory, uniqueJiraStatuses } from "@/lib/jira/resolve-status";
import { verifyJiraHubSignature } from "@/lib/jira/webhook-auth";
import type { JiraConnectionConfig, JiraIssue } from "@/lib/jira/types";

const config: JiraConnectionConfig = {
  workspaceSlug: "pe-development",
  baseUrl: "https://example.atlassian.net",
  email: "sync@example.com",
  apiToken: "token",
  jql: "project = PE",
  webhookSecret: "secret",
};

describe("jira config", () => {
  it("recognizes Jira-linked workspace slugs", () => {
    expect(isJiraWorkspaceSlug("pe-development")).toBe(true);
    expect(isJiraWorkspaceSlug("platform-development")).toBe(true);
    expect(isJiraWorkspaceSlug("pe-operations")).toBe(true);
    expect(isJiraWorkspaceSlug("development-operations")).toBe(true);
    expect(isJiraWorkspaceSlug("datalake-operations")).toBe(true);
    expect(isJiraWorkspaceSlug("hot-topics")).toBe(false);
  });

  it("returns null when workspace env is not configured", () => {
    expect(getJiraConnectionForSlug("pe-development")).toBeNull();
  });
});

describe("mapJiraIssue", () => {
  it("maps summary, status, assignee, and progress from status category", () => {
    const issue: JiraIssue = {
      id: "10001",
      key: "PE-12",
      fields: {
        summary: "Upgrade billing service",
        description: "Roll out the new billing pipeline",
        status: { name: "In Progress", statusCategory: { key: "indeterminate" } },
        assignee: { displayName: "Alex Owner" },
        duedate: "2026-08-01",
        created: "2026-06-01T10:00:00.000Z",
        updated: "2026-07-01T12:00:00.000Z",
        priority: { name: "High" },
        parent: null,
        issuetype: { name: "Story" },
      },
    };

    const mapped = mapJiraIssue(issue, config);
    expect(mapped.title).toBe("Upgrade billing service");
    expect(mapped.jiraStatusName).toBe("In Progress");
    expect(mapped.assignee).toBe("Alex Owner");
    expect(mapped.progress).toBe(50);
    expect(mapped.priority).toBe("high");
    expect(mapped.endDate).toBe("2026-08-01");
    expect(mapped.parentJiraIssueId).toBeNull();
    expect(mapped.issueTypeName).toBe("Story");
  });

  it("prefers Target end custom field over Due Date for endDate", () => {
    const issue: JiraIssue = {
      id: "10011",
      key: "SCRUM-11",
      fields: {
        summary: "Tools Upgrade",
        status: { name: "Planning", statusCategory: { key: "new" } },
        duedate: null,
        created: "2026-08-06T10:00:00.000Z",
        updated: "2026-08-06T12:00:00.000Z",
        customfield_10050: "2026-09-15",
      },
    };

    const mapped = mapJiraIssue(issue, config, { targetEndFieldId: "customfield_10050" });
    expect(mapped.endDate).toBe("2026-09-15");
    expect(mapped.startDate).toBe("2026-08-06");
  });

  it("resolves Epic Link custom field when parent is absent", () => {
    const issue: JiraIssue = {
      id: "10002",
      key: "PE-20",
      fields: {
        summary: "Story under epic",
        status: { name: "To Do", statusCategory: { key: "new" } },
        parent: null,
        issuetype: { name: "Story" },
        customfield_10014: "PE-1",
        updated: "2026-07-01T12:00:00.000Z",
      },
    };

    const mapped = mapJiraIssue(issue, config, { epicLinkFieldId: "customfield_10014" });
    expect(mapped.parentJiraIssueId).toBeNull();
    expect(mapped.parentJiraIssueKey).toBe("PE-1");
  });

  it("truncates long Jira descriptions to the database limit", () => {
    const issue: JiraIssue = {
      id: "10003",
      key: "PE-99",
      fields: {
        summary: "Huge description",
        description: "x".repeat(12000),
        status: { name: "To Do", statusCategory: { key: "new" } },
        updated: "2026-07-01T12:00:00.000Z",
      },
    };

    const mapped = mapJiraIssue(issue, config);
    expect(mapped.description).toHaveLength(10000);
  });
});

describe("verifyJiraHubSignature", () => {
  it("matches Atlassian sample HMAC values", () => {
    expect(
      verifyJiraHubSignature(
        "Hello World!",
        "sha256=a4771c39fbe90f317c7824e83ddef3caae9cb3d976c214ace1f2937e133263c9",
        "It's a Secret to Everybody",
      ),
    ).toBe(true);
  });

  it("rejects invalid signatures", () => {
    expect(
      verifyJiraHubSignature(
        "Hello World!",
        "sha256=deadbeef",
        "It's a Secret to Everybody",
      ),
    ).toBe(false);
  });
});

describe("partitionMappedIssues", () => {
  it("flattens Epic → Story → Sub-task onto Epic as project + two subtasks", () => {
    const epic = {
      jiraIssueId: "1",
      jiraIssueKey: "ODF-1",
      jiraUpdatedAt: "2026-01-01T00:00:00Z",
      title: "Epic",
      description: "",
      assignee: null,
      endDate: null,
      startDate: null,
      priority: "medium" as const,
      progress: 50,
      jiraStatusName: "In Progress",
      jiraStatusCategoryKey: "indeterminate",
      parentJiraIssueId: null,
      parentJiraIssueKey: null,
      issueTypeName: "Epic",
    };
    const story = {
      ...epic,
      jiraIssueId: "2",
      jiraIssueKey: "ODF-2",
      title: "Story",
      parentJiraIssueId: "1",
      parentJiraIssueKey: "ODF-1",
      issueTypeName: "Story",
    };
    const subtask = {
      ...epic,
      jiraIssueId: "3",
      jiraIssueKey: "ODF-3",
      title: "Sub",
      parentJiraIssueId: "2",
      parentJiraIssueKey: "ODF-2",
      issueTypeName: "Sub-task",
    };

    const { projects, children } = partitionMappedIssues([epic, story, subtask]);
    expect(projects.map((issue) => issue.jiraIssueId)).toEqual(["1"]);
    expect(children.map((child) => [child.issue.jiraIssueId, child.parentJiraIssueId])).toEqual([
      ["2", "1"],
      ["3", "1"],
    ]);
  });

  it("nests stories under epics when only Epic Link key is present", () => {
    const epic = {
      jiraIssueId: "10",
      jiraIssueKey: "PE-1",
      jiraUpdatedAt: "2026-01-01T00:00:00Z",
      title: "Epic",
      description: "",
      assignee: null,
      endDate: null,
      startDate: null,
      priority: "medium" as const,
      progress: 50,
      jiraStatusName: "In Progress",
      jiraStatusCategoryKey: "indeterminate",
      parentJiraIssueId: null,
      parentJiraIssueKey: null,
      issueTypeName: "Epic",
    };
    const story = {
      ...epic,
      jiraIssueId: "11",
      jiraIssueKey: "PE-2",
      title: "Story",
      parentJiraIssueId: null,
      parentJiraIssueKey: "PE-1",
      issueTypeName: "Story",
    };

    const { projects, children } = partitionMappedIssues([epic, story]);
    expect(projects.map((issue) => issue.jiraIssueId)).toEqual(["10"]);
    expect(children).toEqual([{ issue: story, parentJiraIssueId: "10" }]);
  });
});

describe("active sprint visibility", () => {
  it("reads the project key from the sync query", () => {
    expect(projectKeyFromJql("project = SCRUM ORDER BY updated DESC")).toBe("SCRUM");
    expect(projectKeyFromJql('project = "SCRUM"')).toBe("SCRUM");
  });

  it("accepts a team-managed board, which Jira types as simple", () => {
    expect(pickSprintBoard([{ id: 1, type: "simple" }])).toEqual({ id: 1, type: "simple" });
    expect(pickSprintBoard([{ id: 4, type: "kanban" }, { id: 2, type: "scrum" }])).toEqual({
      id: 2,
      type: "scrum",
    });
  });

  it("keeps active-sprint issues and their subtasks, and drops closed-sprint issues", () => {
    const issues: JiraIssue[] = [
      { id: "1", key: "SCRUM-81", fields: { summary: "New Disks" } },
      { id: "2", key: "SCRUM-82", fields: { summary: "Child", parent: { key: "SCRUM-81" } } },
      { id: "3", key: "SCRUM-26", fields: { summary: "New DPI", status: { name: "Done" } } },
    ];

    expect(issuesVisibleOnActiveSprint(issues, new Set(["SCRUM-81"])).map((issue) => issue.key)).toEqual([
      "SCRUM-81",
      "SCRUM-82",
    ]);
  });
});

describe("inferReportingCategory", () => {
  it("keeps Done in completed and To Do in active for KPIs only", () => {
    expect(inferReportingCategory("Done", "done")).toBe("completed");
    expect(inferReportingCategory("To Do", "new")).toBe("active");
    expect(inferReportingCategory("Blocked", "indeterminate")).toBe("risk");
  });
});

describe("uniqueJiraStatuses", () => {
  it("preserves exact Jira status names", () => {
    expect(uniqueJiraStatuses([
      { jiraStatusName: "In Review", jiraStatusCategoryKey: "indeterminate" },
      { jiraStatusName: "in review", jiraStatusCategoryKey: "indeterminate" },
      { jiraStatusName: "To Do", jiraStatusCategoryKey: "new" },
    ]).map((status) => status.name)).toEqual(["In Review", "To Do"]);
  });
});

describe("displayStatusName", () => {
  it("renames Dev Ops To Do and In Review labels only", async () => {
    const { displayStatusName } = await import("@/lib/jira/status-display");
    expect(displayStatusName("development-operations", "To Do")).toBe("Planning");
    expect(displayStatusName("development-operations", "In Review")).toBe("Delayed");
    expect(displayStatusName("development-operations", "In Progress")).toBe("In Progress");
    expect(displayStatusName("pe-operations", "To Do")).toBe("To Do");
    expect(displayStatusName("pe-operations", "In Review")).toBe("In Review");
  });

  it("folds PE Development statuses into Planning / In Progress / Done / Delayed", async () => {
    const { displayStatusName } = await import("@/lib/jira/status-display");
    expect(displayStatusName("pe-development", "Planning")).toBe("Planning");
    expect(displayStatusName("pe-development", "Development")).toBe("In Progress");
    expect(displayStatusName("pe-development", "RFT")).toBe("In Progress");
    expect(displayStatusName("pe-development", "FUT")).toBe("In Progress");
    expect(displayStatusName("pe-development", "Review")).toBe("In Progress");
    expect(displayStatusName("pe-development", "Live")).toBe("Done");
    expect(displayStatusName("pe-development", "Closed")).toBe("Done");
    expect(displayStatusName("pe-development", "Pending")).toBe("Delayed");
    expect(displayStatusName("pe-development", "On Hold")).toBe("Delayed");
    expect(displayStatusName("pe-development", "Open")).toBe("Delayed");
    expect(displayStatusName("pe-development", "In Progress")).toBe("In Progress");
  });
});

describe("statusSortUpdates", () => {
  it("orders Dev Ops statuses as Planning, In Progress, Done, Delayed", async () => {
    const { statusSortUpdates } = await import("@/lib/jira/status-display");
    const updates = statusSortUpdates("development-operations", [
      { id: "d", name: "Delayed", sort_order: 0 },
      { id: "p", name: "Planning", sort_order: 1 },
      { id: "done", name: "Done", sort_order: 2 },
      { id: "ip", name: "In Progress", sort_order: 3 },
      { id: "extra", name: "Blocked", sort_order: 4 },
    ]);
    expect(updates).toEqual([
      { id: "p", sort_order: 0 },
      { id: "ip", sort_order: 1 },
      { id: "d", sort_order: 3 },
    ]);
    expect(statusSortUpdates("pe-operations", [
      { id: "a", name: "To Do", sort_order: 0 },
    ])).toEqual([]);
  });

  it("orders PE Development statuses as Planning, In Progress, Done, Delayed", async () => {
    const { statusSortUpdates } = await import("@/lib/jira/status-display");
    expect(statusSortUpdates("pe-development", [
      { id: "d", name: "Delayed", sort_order: 0 },
      { id: "done", name: "Done", sort_order: 1 },
      { id: "ip", name: "In Progress", sort_order: 2 },
      { id: "p", name: "Planning", sort_order: 3 },
    ])).toEqual([
      { id: "p", sort_order: 0 },
      { id: "ip", sort_order: 1 },
      { id: "done", sort_order: 2 },
      { id: "d", sort_order: 3 },
    ]);
  });
});

describe("removeUnusedSeedStatuses", () => {
  it("does not delete statuses when the keep set is empty", async () => {
    const { removeUnusedSeedStatuses } = await import("@/lib/jira/ensure-statuses");
    const from = vi.fn(() => {
      throw new Error("supabase should not be queried when keep set is empty");
    });
    await expect(
      removeUnusedSeedStatuses({ from } as never, "workspace-id", new Set()),
    ).resolves.toBeUndefined();
    expect(from).not.toHaveBeenCalled();
  });
});
