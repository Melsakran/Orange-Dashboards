import { isDaCategoryTab, type DaCategoryTab } from "./categories";
import type { OpsTeam } from "./types";

export type OpsOperationsTab = "merge" | "issues";
export type OpsRequestsTab = OpsOperationsTab | DaCategoryTab;

export function defaultTabForTeam(team: OpsTeam): OpsRequestsTab {
  return team === "data_analytics" ? "new-dashboard" : "merge";
}

/** Parse `?tab=` in the context of the selected team. */
export function opsTabFromParam(
  value: string | string[] | undefined,
  team: OpsTeam,
): OpsRequestsTab {
  const tab = Array.isArray(value) ? value[0] : value;
  if (team === "data_analytics") {
    return tab && isDaCategoryTab(tab) ? tab : "new-dashboard";
  }
  return tab === "issues" ? "issues" : "merge";
}

/** URL value for `tab`; omit when it is the team's default. */
export function opsTabToParam(tab: OpsRequestsTab, team: OpsTeam): string | null {
  if (team === "data_analytics") {
    return tab === "new-dashboard" ? null : tab;
  }
  return tab === "merge" ? null : tab;
}

export function isOperationsTab(tab: OpsRequestsTab): tab is OpsOperationsTab {
  return tab === "merge" || tab === "issues";
}
