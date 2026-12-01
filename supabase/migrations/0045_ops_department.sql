-- The service-desk export labels department "debt". Store it and accept older uploads that omit it.

alter table public.ops_requests
  add column if not exists department text not null default '';
alter table public.ops_requests
  add column if not exists department_key text not null default '';

create or replace function public.replace_ops_requests(p_file_name text, p_rows jsonb, p_team text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_upload_id uuid;
  v_email text;
begin
  if not (select public.is_admin()) then
    raise exception 'admin access required';
  end if;
  if p_team is null or p_team not in ('operations', 'data_analytics') then
    raise exception 'unknown team';
  end if;

  lock table public.ops_requests in exclusive mode;

  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'rows must be a JSON array';
  end if;
  if jsonb_array_length(p_rows) = 0 then
    raise exception 'rows must not be empty';
  end if;

  select email into v_email from public.admin_users where auth_user_id = (select auth.uid());

  insert into public.ops_request_uploads (uploaded_by, uploaded_by_email, file_name, row_count, team)
  values (
    (select auth.uid()),
    v_email,
    coalesce(nullif(trim(p_file_name), ''), 'upload'),
    jsonb_array_length(p_rows),
    p_team
  )
  returning id into v_upload_id;

  delete from public.ops_requests where source = 'import' and team = p_team;
  delete from public.ops_requests
   where source = 'manual'
     and team = p_team
     and interaction_id in (select trim(value ->> 'interaction_id') from jsonb_array_elements(p_rows));

  insert into public.ops_requests (
    interaction_id, status, assignment_time, title, request_title, description,
    requestor_name, requestor_key, department, department_key, close_date, closure_code, closure_comments,
    assigned_to, assigned_to_key, request_type, is_merge_request, source, team, upload_id
  )
  select
    trim(r.interaction_id),
    lower(trim(r.status)),
    r.assignment_time,
    coalesce(r.title, ''),
    coalesce(r.request_title, ''),
    coalesce(r.description, ''),
    coalesce(r.requestor_name, ''),
    coalesce(r.requestor_key, ''),
    coalesce(r.department, ''),
    coalesce(r.department_key, lower(r.department), ''),
    r.close_date,
    coalesce(r.closure_code, ''),
    coalesce(r.closure_comments, ''),
    coalesce(r.assigned_to, ''),
    coalesce(r.assigned_to_key, ''),
    coalesce(r.request_type, ''),
    coalesce(r.is_merge_request, false),
    'import',
    p_team,
    v_upload_id
  from jsonb_to_recordset(p_rows) as r(
    interaction_id text, status text, assignment_time timestamp, title text,
    request_title text, description text, requestor_name text, requestor_key text,
    department text, department_key text,
    close_date timestamp, closure_code text, closure_comments text,
    assigned_to text, assigned_to_key text, request_type text, is_merge_request boolean
  );

  return v_upload_id;
end;
$$;
