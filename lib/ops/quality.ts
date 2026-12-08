import { normalizeTypeLabel } from "./categories";

export const DQ_CATEGORY_TABS = ["investigate", "quality-testing", "ntra", "other"] as const;

export type DqCategoryTab = (typeof DQ_CATEGORY_TABS)[number];

export const DQ_CATEGORY_OPTIONS: ReadonlyArray<{
  value: DqCategoryTab;
  label: string;
  requestType: string;
}> = [
  { value: "investigate", label: "Investigate", requestType: "Investigate" },
  { value: "quality-testing", label: "Quality Testing", requestType: "Quality Testing" },
  { value: "ntra", label: "NTRA", requestType: "NTRA" },
  { value: "other", label: "Other", requestType: "" },
];

export function dqCategoryTabForRequestType(requestType: string): DqCategoryTab {
  const normalized = normalizeTypeLabel(requestType);
  if (!normalized) return "other";
  for (const option of DQ_CATEGORY_OPTIONS) {
    if (option.value === "other") continue;
    if (normalizeTypeLabel(option.requestType) === normalized) return option.value;
  }
  return "other";
}

export function requestTypeForDqTab(tab: DqCategoryTab): string {
  return DQ_CATEGORY_OPTIONS.find((option) => option.value === tab)?.requestType ?? "";
}

export function isDqCategoryTab(value: string): value is DqCategoryTab {
  return (DQ_CATEGORY_TABS as readonly string[]).includes(value);
}
