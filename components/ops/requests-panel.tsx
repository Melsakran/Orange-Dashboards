"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
  breakdownByClosureCode,
  groupByPerson,
  summarizeKpis,
  weeklyBuckets,
  type OpsStatusFilter,
} from "@/lib/ops/analytics";
import type { OpsRequest } from "@/lib/ops/types";
import { OpsBreakdowns } from "./ops-breakdowns";
import { OpsKpis } from "./ops-kpis";
import { OpsTicketList } from "./ops-ticket-list";
import { OpsTimeline } from "./ops-timeline";
import type { OpsAdminContext } from "./request-admin-actions";
import { useClientNow } from "./use-client-now";

/** One layout for every view: KPIs, weekly chart, closure codes, departments, and the list. */
function EmptyRequests({ noun, teamLabel, isAdmin }: { noun: string; teamLabel: string; isAdmin: boolean }) {
  return (
    <section className="view-state ops-empty">
      <p className="view-state-title">
        No {noun} for {teamLabel} yet.
      </p>
      <p>
        {isAdmin
          ? "Use Upload above to add a service-desk export, or add one manually."
          : "An admin hasn't added any yet."}
      </p>
    </section>
  );
}

export function RequestsPanel({
  requests,
  kpiRequests,
  noun,
  kpiNoun,
  teamLabel,
  isAdmin,
  admin,
  statusCards = "detailed",
  afterKpis,
}: {
  /** Requests shown in the chart, breakdowns, and list. */
  requests: OpsRequest[];
  /** Requests counted on the KPI cards. Defaults to `requests`. */
  kpiRequests?: OpsRequest[];
  /** Plural noun for the list copy, e.g. "merge requests" or "issues". */
  noun: string;
  /** Plural noun for the total KPI. Defaults to `noun`. */
  kpiNoun?: string;
  teamLabel: string;
  isAdmin: boolean;
  /** Admin-only edit and delete for manual items; omitted for visitors. */
  admin?: OpsAdminContext;
  statusCards?: "detailed" | "binary";
  /** Rendered under the KPI cards, e.g. the Data Analytics category toggle. */
  afterKpis?: ReactNode;
}) {
  const nowMs = useClientNow();
  const [statusFilter, setStatusFilter] = useState<OpsStatusFilter>("all");
  const metricsSource = kpiRequests ?? requests;

  const kpis = useMemo(() => summarizeKpis(metricsSource, nowMs), [metricsSource, nowMs]);
  const closureCodes = useMemo(() => breakdownByClosureCode(requests), [requests]);
  const departments = useMemo(() => groupByPerson(requests, "department"), [requests]);
  const weeks = useMemo(() => weeklyBuckets(requests), [requests]);

  if (!metricsSource.length) {
    return (
      <>
        {afterKpis}
        <EmptyRequests noun={noun} teamLabel={teamLabel} isAdmin={isAdmin} />
      </>
    );
  }

  return (
    <>
      <OpsKpis
        kpis={kpis}
        noun={kpiNoun ?? noun}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        statusCards={statusCards}
      />
      {afterKpis}
      {requests.length ? (
        <>
          <OpsTimeline weeks={weeks} />
          <OpsBreakdowns closureCodes={closureCodes} departments={departments} />
          <OpsTicketList
            requests={requests}
            statusFilter={statusFilter}
            onStatusFilterChange={setStatusFilter}
            admin={admin}
            groupOpenStatuses={statusCards === "binary"}
          />
        </>
      ) : (
        <EmptyRequests noun={noun} teamLabel={teamLabel} isAdmin={isAdmin} />
      )}
    </>
  );
}
