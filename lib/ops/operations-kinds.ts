import { normalizeTypeLabel } from "./categories";

/** Operations Request Type values that belong on the Deployments tab. */
const DEPLOYMENT_TYPES = [
  "merge request",
  "new tables sync",
  "cvm static list",
  "cvm new plan",
  "cvm adding column to plan",
  "cvm re-send plan",
  "cvm stop plan",
  "cvm view deployment",
] as const;

export type OpsOperationsTab = "merge" | "issues" | "adhoc";

/** Drop bracketed export labels so "[CVM] Static List" matches "CVM Static List". */
export function canonicalRequestType(value: string): string {
  return normalizeTypeLabel(value.replace(/[\[\]]/g, " "));
}

export function isDeploymentRequestType(value: string): boolean {
  return (DEPLOYMENT_TYPES as readonly string[]).includes(canonicalRequestType(value));
}

export function isAdhocRequestType(value: string): boolean {
  return canonicalRequestType(value) === "adhoc";
}

/**
 * Deployments and Issues come from Request Type. A stored merge flag still counts as a
 * deployment when the type is blank, so rows imported before this mapping stay put.
 */
export function operationsTabForRequest(request: {
  requestType: string;
  isMergeRequest: boolean;
}): OpsOperationsTab {
  if (isAdhocRequestType(request.requestType)) return "adhoc";
  if (isDeploymentRequestType(request.requestType)) return "merge";
  if (canonicalRequestType(request.requestType)) return "issues";
  return request.isMergeRequest ? "merge" : "issues";
}
