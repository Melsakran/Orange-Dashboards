-- Allow manual items to store an explicit request_type (Data Analytics Category).
-- Merge kind still forces "Merge Request". Non-merge uses p_item.request_type when present.

create or replace function public.save_ops_manual_item(p_item jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := nullif(p_item ->> 'id', '')::uuid;
  v_kind text := p_item ->> 'kind';
  v_team text := coalesce(nullif(p_item ->> 'team', ''), 'operations');
  v_interaction_id text := nullif(btrim(coalesce(p_item ->> 'interaction_id', '')), '');
  v_status text := lower(btrim(coalesce(p_item ->> 'status', '')));
  v_title text := btrim(coalesce(p_item ->> 'request_title', ''));
  v_requestor text := btrim(coalesce(p_item ->> 'requestor_name', ''));
  v_assignee text := btrim(coalesce(p_item ->> 'assigned_to', ''));
  v_request_type text := btrim(coalesce(p_item ->> 'request_type', ''));
  v_is_merge boolean;
  v_area uuid;
  v_owner text;
begin
  if not (select public.is_admin()) then
    raise exception 'admin access required';
  end if;
  if v_team not in ('operations', 'data_analytics') then
    raise exception 'unknown team';
  end if;
  if v_kind is null or v_kind not in ('merge', 'issue') then
    raise exception 'kind must be merge or issue';
  end if;
  if v_status not in ('open', 'in_progress', 'pending', 'closed') then
    raise exception 'unknown status';
  end if;
  if v_title = '' or char_length(v_title) > 300 then
    raise exception 'title is required (300 characters at most)';
  end if;

  v_is_merge := v_kind = 'merge';
  v_request_type := case when v_is_merge then 'Merge Request' else v_request_type end;
  v_area := case when v_is_merge then null else nullif(p_item ->> 'area_id', '')::uuid end;
  v_owner := case when v_is_merge then '' else btrim(coalesce(p_item ->> 'owner_name', '')) end;

  if v_id is not null then
    -- An update keeps the item's team, whatever the payload says.
    select team into v_team
      from public.ops_requests
     where id = v_id and source = 'manual';
    if not found then
      raise exception 'manual item not found';
    end if;
  end if;

  if v_interaction_id is not null and exists (
    select 1 from public.ops_requests
     where interaction_id = v_interaction_id
       and team = v_team
       and (v_id is null or id <> v_id)
  ) then
    raise exception 'interaction id % already exists', v_interaction_id;
  end if;

  if v_id is null then
    insert into public.ops_requests (
      interaction_id, status, assignment_time, close_date, request_title, description,
      requestor_name, requestor_key, assigned_to, assigned_to_key, closure_code,
      is_merge_request, request_type, source, team, area_id, owner_name, upload_id
    ) values (
      coalesce(v_interaction_id,
        'MAN-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
      v_status,
      (p_item ->> 'assignment_time')::timestamp,
      nullif(p_item ->> 'close_date', '')::timestamp,
      v_title,
      btrim(coalesce(p_item ->> 'description', '')),
      v_requestor,
      lower(v_requestor),
      v_assignee,
      lower(v_assignee),
      btrim(coalesce(p_item ->> 'closure_code', '')),
      v_is_merge,
      v_request_type,
      'manual',
      v_team,
      v_area,
      v_owner,
      null
    )
    returning id into v_id;
  else
    update public.ops_requests
       set interaction_id = coalesce(v_interaction_id, interaction_id),
           status = v_status,
           assignment_time = (p_item ->> 'assignment_time')::timestamp,
           close_date = nullif(p_item ->> 'close_date', '')::timestamp,
           request_title = v_title,
           description = btrim(coalesce(p_item ->> 'description', '')),
           requestor_name = v_requestor,
           requestor_key = lower(v_requestor),
           assigned_to = v_assignee,
           assigned_to_key = lower(v_assignee),
           closure_code = btrim(coalesce(p_item ->> 'closure_code', '')),
           is_merge_request = v_is_merge,
           request_type = v_request_type,
           area_id = v_area,
           owner_name = v_owner
     where id = v_id and source = 'manual';
    if not found then
      raise exception 'manual item not found';
    end if;
  end if;
  return v_id;
end;
$$;
