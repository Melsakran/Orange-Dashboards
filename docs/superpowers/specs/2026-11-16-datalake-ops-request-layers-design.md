# Data Lake Ops request filter layers

## Goal

Three navigation layers under datalake-ops Requests, with Data Analytics typed by Svc Options `Category` instead of Operations’ Issues / Merge Requests.

## Layers

1. **Projects | Requests** (unchanged)
2. **Operations | Data Analytics** (team; shown before type)
3. **Type**
   - Operations: **Merge Requests | Issues** (`isMergeRequest`)
   - Data Analytics: **New dashboard | New report | Adhoc report | Other** (fixed; blank/unknown → Other)

## Data

- No DB migration. Reuse `request_type` / `is_merge_request`.
- Operations import: parse `RequestType` as today; merge when type is “Merge Request”.
- Data Analytics import: parse `Category` into `requestType`; `isMergeRequest = false`.
- Filtering for DA: normalize label match to the four tabs; anything else → Other.
- Manual add on DA: create with the selected category as `requestType` (Other → empty or `"Other"`; prefer empty for Other so re-import blanks land the same).

## URL

- `?view=requests`
- `?team=analytics` for Data Analytics
- `?tab=` — Operations: omit for merge, `issues` for issues; DA: `new-dashboard` | `new-report` | `adhoc-report` | `other` (default `new-dashboard`)

## Out of scope

Projects view, ownership tables, schema changes.
