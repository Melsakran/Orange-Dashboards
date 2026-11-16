/** Fixed Data Analytics Category tabs (Svc Options `Category`), plus Other for blank/unknown. */

export const DA_CATEGORY_TABS = [
  "new-dashboard",
  "new-report",
  "adhoc-report",
  "other",
] as const;

export type DaCategoryTab = (typeof DA_CATEGORY_TABS)[number];

export const DA_CATEGORY_OPTIONS: ReadonlyArray<{
  value: DaCategoryTab;
  label: string;
  /** Stored in requestType; empty for Other. */
  requestType: string;
}> = [
  { value: "new-dashboard", label: "New dashboard", requestType: "New dashboard" },
  { value: "new-report", label: "New report", requestType: "New report" },
  { value: "adhoc-report", label: "Adhoc report", requestType: "Adhoc report" },
  { value: "other", label: "Other", requestType: "" },
];

export function normalizeTypeLabel(value: string): string {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

export function daCategoryTabForRequestType(requestType: string): DaCategoryTab {
  const normalized = normalizeTypeLabel(requestType);
  if (!normalized) return "other";
  for (const option of DA_CATEGORY_OPTIONS) {
    if (option.value === "other") continue;
    if (normalizeTypeLabel(option.requestType) === normalized) return option.value;
  }
  return "other";
}

export function requestTypeForDaTab(tab: DaCategoryTab): string {
  return DA_CATEGORY_OPTIONS.find((option) => option.value === tab)?.requestType ?? "";
}

export function isDaCategoryTab(value: string): value is DaCategoryTab {
  return (DA_CATEGORY_TABS as readonly string[]).includes(value);
}
