import type { JiraIssue } from "@/lib/jira/types";

/**
 * Keep issues that are on the active sprint, plus their subtasks.
 * A Scrum board hides issues once their sprint is completed.
 */
export function issuesVisibleOnActiveSprint(
  issues: JiraIssue[],
  sprintIssueKeys: Set<string>,
): JiraIssue[] {
  const byKey = new Map(issues.map((issue) => [issue.key, issue]));

  function onSprint(issue: JiraIssue, seen: Set<string>): boolean {
    if (sprintIssueKeys.has(issue.key)) return true;
    const parentKey = issue.fields.parent?.key?.trim();
    if (!parentKey || seen.has(issue.key)) return false;
    seen.add(issue.key);
    if (sprintIssueKeys.has(parentKey)) return true;
    const parent = byKey.get(parentKey);
    return parent ? onSprint(parent, seen) : false;
  }

  return issues.filter((issue) => onSprint(issue, new Set()));
}
