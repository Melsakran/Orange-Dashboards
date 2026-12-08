"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { formatUploadedAt } from "@/lib/ops/analytics";
import {
  DA_CATEGORY_OPTIONS,
  daCategoryTabForRequestType,
  requestTypeForDaTab,
  type DaCategoryTab,
} from "@/lib/ops/categories";
import { operationsTabForRequest } from "@/lib/ops/operations-kinds";
import {
  DQ_CATEGORY_OPTIONS,
  dqCategoryTabForRequestType,
  requestTypeForDqTab,
  type DqCategoryTab,
} from "@/lib/ops/quality";
import {
  defaultTabForTeam,
  isOperationsTab,
  opsTabToParam,
  type OpsOperationsTab,
  type OpsRequestsTab,
} from "@/lib/ops/request-tabs";
import {
  OPS_TEAMS,
  OPS_TEAM_LABELS,
  opsTeamToParam,
  type OpsDataset,
  type OpsTeam,
} from "@/lib/ops/types";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import { ManualItemForm, type ManualItemKind } from "./manual-item-form";
import { OpsUpload } from "./ops-upload";
import type { OpsAdminContext } from "./request-admin-actions";
import { RequestsPanel } from "./requests-panel";

export type { OpsRequestsTab } from "@/lib/ops/request-tabs";

const OPS_TAB_OPTIONS: ReadonlyArray<{ value: OpsOperationsTab; label: string }> = [
  { value: "merge", label: "Deployments" },
  { value: "issues", label: "Issues" },
  { value: "adhoc", label: "Adhoc" },
];

const DQ_TAB_OPTIONS: ReadonlyArray<{ value: DqCategoryTab; label: string }> = DQ_CATEGORY_OPTIONS.map(
  (option) => ({ value: option.value, label: option.label }),
);

const DA_TAB_OPTIONS: ReadonlyArray<{ value: DaCategoryTab; label: string }> = DA_CATEGORY_OPTIONS.map(
  (option) => ({ value: option.value, label: option.label }),
);

const TEAM_OPTIONS: ReadonlyArray<{ value: OpsTeam; label: string }> = OPS_TEAMS.map((value) => ({
  value,
  label: OPS_TEAM_LABELS[value],
}));

function tabCopy(tab: OpsRequestsTab, team: OpsTeam) {
  if (team === "data_analytics") {
    const option = DA_CATEGORY_OPTIONS.find((entry) => entry.value === tab) ?? DA_CATEGORY_OPTIONS[0];
    const noun = option.label.toLowerCase();
    return {
      kind: "issue" as ManualItemKind,
      noun: `${noun} requests`,
      addLabel: `Add ${noun}`,
      requestType: requestTypeForDaTab(option.value),
    };
  }
  if (team === "data_quality") {
    const option = DQ_CATEGORY_OPTIONS.find((entry) => entry.value === tab) ?? DQ_CATEGORY_OPTIONS[0];
    const noun = option.label.toLowerCase();
    return {
      kind: "issue" as ManualItemKind,
      noun: `${noun} requests`,
      addLabel: `Add ${noun}`,
      requestType: requestTypeForDqTab(option.value),
    };
  }
  if (tab === "merge") {
    return {
      kind: "merge" as ManualItemKind,
      noun: "deployments",
      addLabel: "Add deployment",
      requestType: "Merge Request",
    };
  }
  if (tab === "adhoc") {
    return {
      kind: "adhoc" as ManualItemKind,
      noun: "adhoc requests",
      addLabel: "Add adhoc request",
      requestType: "Adhoc",
    };
  }
  return {
    kind: "issue" as ManualItemKind,
    noun: "issues",
    addLabel: "Add issue",
    requestType: "",
  };
}

function uploadSummary(dataset: OpsDataset, team: OpsTeam) {
  const upload = dataset.uploads[team];
  if (!upload) return `No data uploaded yet for ${OPS_TEAM_LABELS[team]}`;
  const by = upload.uploadedByEmail ? ` by ${upload.uploadedByEmail}` : "";
  return `Last updated ${formatUploadedAt(upload.uploadedAt)}${by} · ${upload.rowCount} imported`;
}

export function OpsRequestsView({
  dataset,
  isAdmin,
  loadError = null,
  toolbar,
  initialTab,
  initialTeam = "operations",
}: {
  dataset: OpsDataset;
  isAdmin: boolean;
  loadError?: string | null;
  toolbar?: ReactNode;
  initialTab?: OpsRequestsTab;
  initialTeam?: OpsTeam;
}) {
  const { requests } = dataset;
  const [team, setTeam] = useState<OpsTeam>(initialTeam);
  const [tab, setTab] = useState<OpsRequestsTab>(initialTab ?? defaultTabForTeam(initialTeam));
  const router = useRouter();
  const refresh = useCallback(() => router.refresh(), [router]);
  const [adding, setAdding] = useState(false);
  const admin = useMemo<OpsAdminContext | undefined>(
    () => (isAdmin ? { onChanged: refresh } : undefined),
    [isAdmin, refresh],
  );
  const teamRequests = useMemo(() => requests.filter((request) => request.team === team), [requests, team]);
  const visibleRequests = useMemo(() => {
    if (team === "data_analytics") {
      const category = isOperationsTab(tab) ? "new-dashboard" : tab;
      return teamRequests.filter(
        (request) => daCategoryTabForRequestType(request.requestType) === category,
      );
    }
    if (team === "data_quality") {
      const category = isOperationsTab(tab) || !DQ_CATEGORY_OPTIONS.some((option) => option.value === tab)
        ? "investigate"
        : tab;
      return teamRequests.filter(
        (request) => dqCategoryTabForRequestType(request.requestType) === category,
      );
    }
    const opsTab = isOperationsTab(tab) ? tab : "merge";
    return teamRequests.filter((request) => operationsTabForRequest(request) === opsTab);
  }, [teamRequests, tab, team]);
  const manualInteractionIds = useMemo(
    () =>
      new Set(
        teamRequests.filter((request) => request.source === "manual").map((request) => request.interactionId),
      ),
    [teamRequests],
  );
  const closeAdd = useCallback(() => setAdding(false), []);
  const added = useCallback(() => {
    setAdding(false);
    refresh();
  }, [refresh]);
  const copy = tabCopy(tab, team);
  const teamLabel = OPS_TEAM_LABELS[team];
  const analytics = team === "data_analytics";
  const quality = team === "data_quality";
  const categoryTab = isOperationsTab(tab) ? "new-dashboard" : tab;
  const qualityTab = DQ_CATEGORY_OPTIONS.some((option) => option.value === tab) ? tab : "investigate";

  function syncUrl(update: (params: URLSearchParams) => void) {
    const url = new URL(window.location.href);
    update(url.searchParams);
    window.history.replaceState(window.history.state, "", url);
  }

  function writeTabParam(params: URLSearchParams, nextTab: OpsRequestsTab, nextTeam: OpsTeam) {
    const value = opsTabToParam(nextTab, nextTeam);
    if (value) params.set("tab", value);
    else params.delete("tab");
  }

  function changeTab(next: OpsRequestsTab) {
    setTab(next);
    syncUrl((params) => writeTabParam(params, next, team));
  }

  function changeTeam(next: OpsTeam) {
    const nextTab = defaultTabForTeam(next);
    setTeam(next);
    setTab(nextTab);
    setAdding(false);
    syncUrl((params) => {
      const value = opsTeamToParam(next);
      if (value) params.set("team", value);
      else params.delete("team");
      writeTabParam(params, nextTab, next);
    });
  }

  return (
    <div className="ops-requests-view">
      <div className="kpi-row-header">
        {toolbar}
        <div className="ops-requests-meta">
          <p className="workspace-description">
            {loadError ? "Couldn't load the latest data" : uploadSummary(dataset, team)}
          </p>
          {isAdmin ? (
            <OpsUpload team={team} onUploaded={refresh} manualInteractionIds={manualInteractionIds} />
          ) : null}
        </div>
      </div>

      <div className="kpi-row-header ops-tab-row">
        <div className="ops-tab-toggles">
          <SegmentedToggle label="Team" options={TEAM_OPTIONS} value={team} onChange={changeTeam} />
        </div>
        <div className="ops-tab-actions">
          {isAdmin && !loadError ? (
            <button type="button" className="secondary-button" onClick={() => setAdding(true)}>
              {copy.addLabel}
            </button>
          ) : null}
        </div>
      </div>

      {loadError ? (
        <div className="mutation-notice" role="alert">
          <span>{loadError}</span>
        </div>
      ) : (
        <RequestsPanel
          key={team}
          requests={visibleRequests}
          kpiRequests={analytics ? teamRequests : undefined}
          noun={copy.noun}
          kpiNoun={analytics ? "requests" : undefined}
          teamLabel={teamLabel}
          isAdmin={isAdmin}
          admin={admin}
          statusCards={analytics ? "binary" : "detailed"}
          afterKpis={(
            <div className="kpi-row-header ops-tab-row">
              {analytics ? (
                <SegmentedToggle
                  label="Category"
                  options={DA_TAB_OPTIONS}
                  value={categoryTab}
                  onChange={changeTab}
                />
              ) : quality ? (
                <SegmentedToggle
                  label="Request category"
                  options={DQ_TAB_OPTIONS}
                  value={qualityTab}
                  onChange={changeTab}
                />
              ) : (
                <SegmentedToggle
                  label="Request category"
                  options={OPS_TAB_OPTIONS}
                  value={isOperationsTab(tab) ? tab : "merge"}
                  onChange={changeTab}
                />
              )}
            </div>
          )}
        />
      )}
      {adding ? (
        <ManualItemForm
          kind={copy.kind}
          team={team}
          requestType={copy.requestType}
          onClose={closeAdd}
          onSaved={added}
        />
      ) : null}
    </div>
  );
}
