export const OPS_STATUSES = ["open", "in_progress", "pending", "closed"] as const;

export type OpsStatus = (typeof OPS_STATUSES)[number];

export const OPS_STATUS_LABELS: Record<OpsStatus, string> = {
  open: "Open",
  in_progress: "In Progress",
  pending: "Pending",
  closed: "Closed",
};

export function isOpsStatus(value: string): value is OpsStatus {
  return (OPS_STATUSES as readonly string[]).includes(value);
}

export type OpsSource = "import" | "manual";

export type OpsTeam = "operations" | "data_analytics" | "data_quality";

export const OPS_TEAMS: readonly OpsTeam[] = ["operations", "data_analytics", "data_quality"];

export const OPS_TEAM_LABELS: Record<OpsTeam, string> = {
  operations: "Operations",
  data_analytics: "Data Analytics",
  data_quality: "Data Quality",
};

/** URL values; Operations is the default and stays out of the URL. */
const TEAM_PARAMS: Record<Exclude<OpsTeam, "operations">, string> = {
  data_analytics: "analytics",
  data_quality: "quality",
};

export function opsTeamFromParam(value: string | string[] | undefined): OpsTeam {
  const team = Array.isArray(value) ? value[0] : value;
  if (team === TEAM_PARAMS.data_analytics) return "data_analytics";
  if (team === TEAM_PARAMS.data_quality) return "data_quality";
  return "operations";
}

export function opsTeamToParam(team: OpsTeam): string | null {
  if (team === "operations") return null;
  return TEAM_PARAMS[team];
}

// Request timestamps are wall-clock values formatted as YYYY-MM-DDTHH:MM:SS with no timezone.
export interface OpsRequest {
  /** Database id; empty before the request is saved. */
  id: string;
  source: OpsSource;
  /** The team the request belongs to. */
  team: OpsTeam;
  interactionId: string;
  status: OpsStatus;
  assignmentTime: string;
  title: string;
  requestTitle: string;
  description: string;
  requestorName: string;
  requestorKey: string;
  /** Department from the export column "debt". */
  department: string;
  departmentKey: string;
  closeDate: string | null;
  closureCode: string;
  closureComments: string;
  assignedTo: string;
  assignedToKey: string;
  /**
   * From Svc Options: Operations `RequestType`, or Data Analytics `Category`.
   * Empty when missing/unknown (DA blank → Other tab).
   */
  requestType: string;
  isMergeRequest: boolean;
}

export interface OpsUpload {
  team: OpsTeam;
  uploadedAt: string;
  uploadedByEmail: string | null;
  fileName: string;
  rowCount: number;
}

export interface OpsDataset {
  requests: OpsRequest[];
  /** The latest upload of each team; null when the team has none yet. */
  uploads: Record<OpsTeam, OpsUpload | null>;
}

export function emptyOpsDataset(): OpsDataset {
  return {
    requests: [],
    uploads: { operations: null, data_analytics: null, data_quality: null },
  };
}
