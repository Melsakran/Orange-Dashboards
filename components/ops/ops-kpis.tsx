import {
  formatDuration,
  formatPercent,
  type OpsKpis as OpsKpiValues,
  type OpsStatusFilter,
} from "@/lib/ops/analytics";
import {
  OPS_STATUSES,
  OPS_STATUS_LABELS,
  type OpsStatus,
} from "@/lib/ops/types";

const STATUS_COLORS: Record<OpsStatus, string> = {
  open: "#b63027",
  in_progress: "#246a91",
  pending: "#a94806",
  closed: "#237b4b",
};

function Metric({ label, value, meta }: { label: string; value: string | number; meta: string }) {
  return (
    <div className="kpi-card" style={{ ["--kpi-accent" as string]: "var(--orange)" }}>
      <p className="kpi-label">{label}</p>
      <p className="kpi-value">{value}</p>
      <p className="kpi-meta">{meta}</p>
    </div>
  );
}

function StatusCard({
  label,
  count,
  color,
  active,
  onClick,
}: {
  label: string;
  count: number;
  color: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="kpi-card kpi-card-button"
      data-active={active}
      aria-pressed={active}
      style={{ ["--kpi-accent" as string]: color }}
      onClick={onClick}
    >
      <p className="kpi-label">{label}</p>
      <p className="kpi-value">{count}</p>
      <p className="kpi-meta">Click to filter requests</p>
    </button>
  );
}

export function OpsKpis({
  kpis,
  noun = "merge requests",
  statusFilter,
  onStatusFilterChange,
  statusCards = "detailed",
}: {
  kpis: OpsKpiValues;
  /** What the cards count, e.g. "merge requests" or "issues". */
  noun?: string;
  statusFilter: OpsStatusFilter;
  onStatusFilterChange: (filter: OpsStatusFilter) => void;
  /** Data Analytics collapses Open, In Progress, and Pending into one Open card. */
  statusCards?: "detailed" | "binary";
}) {
  const toggle = (filter: OpsStatusFilter, active: boolean) => onStatusFilterChange(active ? "all" : filter);
  const openCount = kpis.counts.open + kpis.counts.in_progress + kpis.counts.pending;

  return (
    <section className="kpi-grid kpi-grid-status" aria-label="Ops request overview">
      <Metric label={`Total ${noun}`} value={kpis.total} meta="For the selected team" />
      {statusCards === "binary" ? (
        <>
          <StatusCard
            label="Open"
            count={openCount}
            color={STATUS_COLORS.open}
            active={statusFilter === "unclosed"}
            onClick={() => toggle("unclosed", statusFilter === "unclosed")}
          />
          <StatusCard
            label="Closed"
            count={kpis.counts.closed}
            color={STATUS_COLORS.closed}
            active={statusFilter === "closed"}
            onClick={() => toggle("closed", statusFilter === "closed")}
          />
        </>
      ) : (
        OPS_STATUSES.map((status) => (
          <StatusCard
            key={status}
            label={OPS_STATUS_LABELS[status]}
            count={kpis.counts[status]}
            color={STATUS_COLORS[status]}
            active={statusFilter === status}
            onClick={() => toggle(status, statusFilter === status)}
          />
        ))
      )}
      <Metric label="Closure rate" value={formatPercent(kpis.closureRate)} meta="Closed of all requests" />
      <Metric
        label="Avg resolution"
        value={formatDuration(kpis.avgResolutionMs)}
        meta={`Median ${formatDuration(kpis.medianResolutionMs)}`}
      />
      <Metric
        label="Open aging"
        value={formatDuration(kpis.avgOpenAgeMs)}
        meta={`Oldest ${formatDuration(kpis.oldestOpenAgeMs)}`}
      />
    </section>
  );
}
