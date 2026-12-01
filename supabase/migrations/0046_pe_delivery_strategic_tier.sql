-- PE Development: allow a third project type, Strategic, beside Critical and Standard.

alter table public.work_items
  drop constraint if exists work_items_project_tier_check;

alter table public.work_items
  add constraint work_items_project_tier_check
    check (project_tier in ('standard', 'critical', 'strategic'));
