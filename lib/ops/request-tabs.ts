import { isDaCategoryTab, type DaCategoryTab } from "./categories";
import { isDqCategoryTab, type DqCategoryTab } from "./quality";
import type { OpsTeam } from "./types";

export type OpsOperationsTab = "merge" | "issues" | "adhoc";
export type OpsRequestsTab = OpsOperationsTab | DaCategoryTab | DqCategoryTab;

export function defaultTabForTeam(team: OpsTeam): OpsRequestsTab {
  if (team === "data_analytics") return "new-dashboard";
  if (team === "data_quality") return "investigate";
  return "merge";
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
  if (team === "data_quality") {
    return tab && isDqCategoryTab(tab) ? tab : "investigate";
  }
  if (tab === "issues" || tab === "adhoc") return tab;
  return "merge";
}

/** URL value for `tab`; omit when it is the team's default. */
export function opsTabToParam(tab: OpsRequestsTab, team: OpsTeam): string | null {
  if (team === "data_analytics") {
    return tab === "new-dashboard" ? null : tab;
  }
  if (team === "data_quality") {
    return tab === "investigate" ? null : tab;
  }
  return tab === "merge" ? null : tab;
}

export function isOperationsTab(tab: OpsRequestsTab): tab is OpsOperationsTab {
  return tab === "merge" || tab === "issues" || tab === "adhoc";
}
