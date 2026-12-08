"use client";

import { FilePickerButton } from "@/components/ui/file-picker-button";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { useFileUpload } from "@/components/ui/use-file-upload";
import { countByStatus } from "@/lib/ops/analytics";
import { DA_CATEGORY_OPTIONS, daCategoryTabForRequestType } from "@/lib/ops/categories";
import { replaceOpsRequests, replaceSubset } from "@/lib/ops/mutations";
import { operationsTabForRequest } from "@/lib/ops/operations-kinds";
import { DQ_CATEGORY_OPTIONS, dqCategoryTabForRequestType } from "@/lib/ops/quality";
import { normalizeRequests, type NormalizeResult } from "@/lib/ops/normalize";
import { OPS_STATUSES, OPS_STATUS_LABELS, OPS_TEAM_LABELS, type OpsTeam } from "@/lib/ops/types";
import { parseSheetFile } from "@/lib/sheets/parse-sheet";
import { createClient } from "@/lib/supabase/client";

function typeBreakdown(result: Extract<NormalizeResult, { ok: true }>, team: OpsTeam) {
  if (team === "data_analytics") {
    const counts = Object.fromEntries(DA_CATEGORY_OPTIONS.map((option) => [option.value, 0])) as Record<
      string,
      number
    >;
    for (const request of result.requests) {
      counts[daCategoryTabForRequestType(request.requestType)] += 1;
    }
    return DA_CATEGORY_OPTIONS.map((option) => `${counts[option.value]} ${option.label.toLowerCase()}`).join(
      " · ",
    );
  }
  if (team === "data_quality") {
    const counts = Object.fromEntries(DQ_CATEGORY_OPTIONS.map((option) => [option.value, 0])) as Record<
      string,
      number
    >;
    for (const request of result.requests) {
      counts[dqCategoryTabForRequestType(request.requestType)] += 1;
    }
    return DQ_CATEGORY_OPTIONS.map((option) => `${counts[option.value]} ${option.label.toLowerCase()}`).join(
      " · ",
    );
  }
  const deployments = result.requests.filter((request) => operationsTabForRequest(request) === "merge").length;
  const adhoc = result.requests.filter((request) => operationsTabForRequest(request) === "adhoc").length;
  const issues = result.requests.length - deployments - adhoc;
  return `${deployments} ${deployments === 1 ? "deployment" : "deployments"} · ${issues} ${
    issues === 1 ? "issue" : "issues"
  } · ${adhoc} adhoc`;
}

function UploadReview({
  result,
  team,
  teamLabel,
  manualInteractionIds,
  saving,
  saveError,
  onCancel,
  onConfirm,
}: {
  result: NormalizeResult;
  team: OpsTeam;
  teamLabel: string;
  manualInteractionIds: ReadonlySet<string>;
  saving: boolean;
  saveError: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (!result.ok) {
    return (
      <>
        <div className="mutation-notice" role="alert">
          <span>
            This file can&apos;t be uploaded. {result.fileError ?? "Fix these problems and try again."} Nothing
            was changed.
          </span>
        </div>
        {result.missingHeaders.length ? (
          <p>Missing columns: {result.missingHeaders.join(", ")}</p>
        ) : null}
        {result.errors.length ? (
          <ul className="ops-upload-errors">
            {result.errors.map((error) => (
              <li key={error.rowNumber}>
                Row {error.rowNumber}
                {error.interactionId ? ` (${error.interactionId})` : ""}: {error.message}
              </li>
            ))}
          </ul>
        ) : null}
        <div className="form-actions">
          <button type="button" className="secondary-button" onClick={onCancel}>Close</button>
        </div>
      </>
    );
  }

  const counts = countByStatus(result.requests);
  const breakdown = OPS_STATUSES
    .map((status) => `${counts[status]} ${OPS_STATUS_LABELS[status].toLowerCase()}`)
    .join(", ");
  // The database replaces a manual item whose Interaction ID appears in the file.
  const fileIds = new Set(result.requests.map((request) => request.interactionId));
  const collisions = [...manualInteractionIds].filter((id) => fileIds.has(id)).length;
  const subset = replaceSubset(team, result.requests);
  const replaceScope = subset === "adhoc"
    ? "imported Adhoc requests. Deployments and Issues stay as they are."
    : subset === "standard"
      ? "imported Deployments and Issues. Adhoc requests stay as they are."
      : `all imported ${teamLabel} requests.`;
  return (
    <>
      <p className="ops-upload-summary">
        {result.requests.length} requests found — {breakdown} · {typeBreakdown(result, team)}
      </p>
      {collisions > 0 ? (
        <p>
          Replacing will update {replaceScope} {collisions} manually added{" "}
          {collisions === 1 ? "item" : "items"} with the same Interaction ID will be replaced by the
          file&apos;s rows.
        </p>
      ) : (
        <p>Replacing will update {replaceScope} Manually added items are kept.</p>
      )}
      {saveError ? (
        <div className="mutation-notice" role="alert">
          <span>{saveError}</span>
        </div>
      ) : null}
      <div className="form-actions">
        <button type="button" className="secondary-button" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
        <button
          type="button"
          className="primary-button"
          onClick={onConfirm}
          disabled={saving}
          data-modal-initial-focus
        >
          {saving ? "Replacing…" : saveError ? "Retry" : "Replace data"}
        </button>
      </div>
    </>
  );
}

export function OpsUpload({
  team,
  onUploaded,
  manualInteractionIds,
}: {
  /** The team the file is uploaded for: it replaces only that team's imported requests. */
  team: OpsTeam;
  onUploaded: () => void;
  /** Interaction IDs of the selected team's manual items currently on the page. */
  manualInteractionIds: ReadonlySet<string>;
}) {
  const { state, close, chooseFile, confirm } = useFileUpload<NormalizeResult>({
    read: async (file) => normalizeRequests(await parseSheetFile(file), team),
    canSave: (result) => result.ok,
    save: async (fileName, result) => {
      if (result.ok) await replaceOpsRequests(createClient(), team, fileName, result.requests);
    },
    onSaved: () => onUploaded(),
  });

  const teamLabel = OPS_TEAM_LABELS[team];
  return (
    <>
      <FilePickerButton inputLabel={`Choose a CSV or Excel file to upload for ${teamLabel}`} onFile={(file) => void chooseFile(file)} />
      {state.phase !== "idle" ? (
        <ModalDialog
          labelledBy="ops-upload-title"
          closeLabel="Close upload"
          onClose={close}
          className="admin-modal ops-upload-modal"
        >
          <p className="eyebrow">Upload for {teamLabel}</p>
          <h2 id="ops-upload-title">{state.fileName}</h2>
          {state.phase === "reading" ? <p role="status">Reading file…</p> : null}
          {state.phase === "failed" ? (
            <div className="mutation-notice" role="alert">
              <span>{state.message}</span>
            </div>
          ) : null}
          {state.phase === "review" ? (
            <UploadReview
              result={state.result}
              team={team}
              teamLabel={teamLabel}
              manualInteractionIds={manualInteractionIds}
              saving={state.saving}
              saveError={state.saveError}
              onCancel={close}
              onConfirm={() => void confirm()}
            />
          ) : null}
        </ModalDialog>
      ) : null}
    </>
  );
}
