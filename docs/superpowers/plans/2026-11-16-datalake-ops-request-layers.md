# Data Lake Ops request layers Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Three-layer Requests navigation (Projects/Requests → Team → Type) with Data Analytics typed by fixed Category tabs.

**Architecture:** Parse `Category` on DA import into `requestType`; filter client-side by team then by Ops merge/issues or DA category tab. Reorder toggles. Soften URL tab parsing for both teams.

**Tech Stack:** Next.js, TypeScript, Vitest, existing ops_requests columns (no schema change for import; optional RPC tweak for manual DA category).

## Tasks

1. Extend `svc-options` with generic select reader + `readCategory`; add DA category helpers in `lib/ops/categories.ts`.
2. Pass team into `normalizeRequests`; DA uses Category, never merge.
3. Update upload review copy for DA category counts.
4. Rewrite `OpsRequestsView` layers + URL; update page/shell tab parsing.
5. Manual add for DA uses current category tab (`requestType`); migrate `save_ops_manual_item` if needed.
6. Update tests; run vitest for ops suites.
