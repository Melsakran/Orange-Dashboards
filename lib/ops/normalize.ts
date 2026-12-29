import { normalizeHeader, type RawSheet } from "@/lib/sheets/parse-sheet";
import { isDeploymentRequestType } from "./operations-kinds";
import { readCategory, readRequestType } from "./svc-options";
import { isOpsStatus, type OpsRequest, type OpsTeam } from "./types";

export const REQUIRED_COLUMNS = [
  "Interaction ID",
  "Status",
  "Assignment Time",
  "Request Title",
  "Description",
  "Close Date",
  "Closure Code",
  "Assigned To",
] as const;

/** Older exports carry Title, Requestor Name, and Closure Comments. Current exports carry Svc Options and debt (department). */
export const OPTIONAL_COLUMNS = [
  "Title",
  "Closure Comments",
  "Svc Options",
  "Requestor Name",
  "Debt",
  "Requestor Name Dept Name",
] as const;

/** Adhoc exports use Title instead of Request Title and have no assignee or description column. */
const ADHOC_OPTIONAL_REQUIRED = ["Request Title", "Description", "Assigned To"] as const;

/** Adhoc rows with no assignee column are filed under this person. */
export const ADHOC_DEFAULT_ASSIGNEE = "marwa.saleh";

export interface RowError {
  rowNumber: number;
  interactionId: string;
  message: string;
}

export type NormalizeResult =
  | { ok: true; requests: OpsRequest[] }
  | { ok: false; missingHeaders: string[]; errors: RowError[]; fileError?: string };

const DATE_PATTERN = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/;

export function parseSheetDate(value: string): string | null {
  const match = value.trim().match(DATE_PATTERN);
  if (!match) return null;
  const [, month, day, year, hour = "0", minute = "0", second = "0"] = match;
  const parts = [month, day, year, hour, minute, second].map(Number);
  const [m, d, y, h, min, s] = parts;
  if (h > 23 || min > 59 || s > 59) return null;
  const date = new Date(Date.UTC(y, m - 1, d, h, min, s));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    return null;
  }
  return date.toISOString().slice(0, 19);
}

function hasHeader(sheet: RawSheet, column: string) {
  return sheet.headers.includes(normalizeHeader(column));
}

export function normalizeRequests(sheet: RawSheet, team: OpsTeam = "operations"): NormalizeResult {
  const missingAdhocPeople = !hasHeader(sheet, "Description") && !hasHeader(sheet, "Assigned To");
  const hasAdhocTitle = hasHeader(sheet, "Title") || hasHeader(sheet, "Request Title");
  const adhocTemplate = team === "operations" && (
    (missingAdhocPeople && hasAdhocTitle)
    || (hasHeader(sheet, "Title") && !hasHeader(sheet, "Request Title"))
  );
  const required = adhocTemplate
    ? REQUIRED_COLUMNS.filter(
      (column) => !(ADHOC_OPTIONAL_REQUIRED as readonly string[]).includes(column),
    )
    : REQUIRED_COLUMNS;
  const missingHeaders: string[] = required.filter((column) => !hasHeader(sheet, column));
  if (adhocTemplate && !hasAdhocTitle) missingHeaders.push("Request Title");
  if (missingHeaders.length) return { ok: false, missingHeaders, errors: [] };

  const errors: RowError[] = [];
  const requests: OpsRequest[] = [];
  const seenIds = new Map<string, number>();
  const analytics = team === "data_analytics";

  for (const row of sheet.rows) {
    const value = (
      column: (typeof REQUIRED_COLUMNS)[number] | (typeof OPTIONAL_COLUMNS)[number],
    ) => row.values[normalizeHeader(column)] ?? "";
    const interactionId = value("Interaction ID");
    const fail = (message: string) => {
      errors.push({ rowNumber: row.rowNumber, interactionId, message });
    };

    if (!interactionId) {
      fail("Interaction ID is required.");
      continue;
    }
    const firstRow = seenIds.get(interactionId);
    if (firstRow !== undefined) {
      fail(`Duplicate Interaction ID (also on row ${firstRow}).`);
      continue;
    }
    seenIds.set(interactionId, row.rowNumber);

    const status = value("Status").trim().toLowerCase().replace(/[\s_-]+/g, "_");
    if (!isOpsStatus(status)) {
      fail(`Unrecognized status "${value("Status")}". Use Open, In Progress, Pending, or Closed.`);
      continue;
    }

    const assignmentRaw = value("Assignment Time");
    if (!assignmentRaw) {
      fail("Assignment Time is required.");
      continue;
    }
    const assignmentTime = parseSheetDate(assignmentRaw);
    if (!assignmentTime) {
      fail(`Unrecognized assignment time "${assignmentRaw}". Use month/day/year.`);
      continue;
    }

    const closeRaw = value("Close Date");
    let closeDate: string | null = null;
    if (closeRaw) {
      closeDate = parseSheetDate(closeRaw);
      if (!closeDate) {
        fail(`Unrecognized close date "${closeRaw}". Use month/day/year.`);
        continue;
      }
      if (closeDate < assignmentTime) {
        fail("Close Date is earlier than Assignment Time.");
        continue;
      }
    }

    const requestorName = value("Requestor Name");
    const department = value("Debt") || value("Requestor Name Dept Name");
    const assignedTo = value("Assigned To")
      || (adhocTemplate && !hasHeader(sheet, "Assigned To") ? ADHOC_DEFAULT_ASSIGNEE : "");
    const svcOptions = value("Svc Options");
    const title = value("Title");
    // Operations uses RequestType. Data Analytics uses Category. Adhoc sheets have no form.
    const requestType = adhocTemplate
      ? "Adhoc"
      : analytics
        ? readCategory(svcOptions)
        : readRequestType(svcOptions);
    requests.push({
      id: "",
      team,
      source: "import",
      interactionId,
      status,
      assignmentTime,
      title,
      requestTitle: value("Request Title") || title,
      description: value("Description"),
      requestorName,
      requestorKey: requestorName.toLowerCase(),
      department,
      departmentKey: department.toLowerCase(),
      closeDate,
      closureCode: value("Closure Code"),
      closureComments: value("Closure Comments"),
      assignedTo,
      assignedToKey: assignedTo.toLowerCase(),
      requestType,
      isMergeRequest: team === "operations" && isDeploymentRequestType(requestType),
    });
  }

  if (errors.length) return { ok: false, missingHeaders: [], errors };
  if (!requests.length) {
    return { ok: false, missingHeaders: [], errors: [], fileError: "The file has no requests." };
  }
  return { ok: true, requests };
}
