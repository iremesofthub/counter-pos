-- Everything done in every business, for the superadmin to trace mistakes (owner, 28 Dec 2026).
-- The database writes it itself, so no screen or device can skip it. Only the superadmin reads it.
create table public.activity_log (
  id bigint generated always as identity primary key,
  business_id uuid not null,  -- no foreign key: the history outlives what it is about
  user_id uuid,               -- null: a guest, or the system
  at timestamptz not null default now(),
  table_name text not null,
  op text not null,
  label text not null default '',
  details jsonb not null default '{}'
);
create index on public.activity_log (business_id, id desc);
create index on public.activity_log (at);
alter table public.activity_log enable row level security;
revoke all on public.activity_log from anon, authenticated;

create function private.log_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  -- Secrets, pictures and bookkeeping are never copied.
  hidden constant text[] := '{pin_hash,token_hash,api_key,wifi_password,code,card_auth,card_ref,image,logo,synced_at,updated_at,config_at,profile_at,last_sent_at,last_test_at}';
  o jsonb;
  n jsonb;
  r jsonb;
  d jsonb;
begin
  -- A problem here must never stop a sale: it is only warned about.
  begin
    if tg_op <> 'INSERT' then o := to_jsonb(old) - hidden; end if;
    if tg_op <> 'DELETE' then n := to_jsonb(new) - hidden; end if;
    -- A till that syncs the same row again has done nothing.
    if tg_op = 'UPDATE' and o = n then return null; end if;
    r := coalesce(n, o);
    if tg_table_name = 'close_sheets' then
      d := jsonb_build_object('date', r -> 'data' -> 'date', 'by', r -> 'data' -> 'by', 'money', r -> 'data' -> 'money');
    elsif tg_op = 'UPDATE' then
      select jsonb_object_agg(e.key, jsonb_build_array(o -> e.key, e.value)) into d
      from jsonb_each(n) e where o -> e.key is distinct from e.value;
    else
      d := r - 'business_id';
    end if;
    select coalesce(jsonb_object_agg(e.key, case when length(e.value::text) > 4000 then '"(long value)"'::jsonb else e.value end), '{}')
      into d from jsonb_each(d) e;
    insert into public.activity_log (business_id, user_id, table_name, op, label, details)
    values (
      (case when tg_table_name = 'businesses' then r ->> 'id' else r ->> 'business_id' end)::uuid,
      (select auth.uid()), tg_table_name, lower(tg_op),
      left(coalesce(r ->> 'name', r ->> 'display_name', r ->> 'receipt_no', r ->> 'recipient', r ->> 'email',
        r ->> 'table_name', r ->> 'stock_id', r -> 'data' ->> 'date', r ->> 'id', ''), 120),
      d);
  exception when others then
    raise warning 'activity log: %', sqlerrm;
  end;
  return null;
end;
$$;
revoke all on function private.log_activity from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['orders', 'products', 'stock_items', 'stock_movements', 'stock_levels', 'close_sheets', 'drafts',
    'memberships', 'invitations', 'staff_requests', 'businesses', 'branches', 'business_email', 'report_emails', 'business_sms',
    'menu_settings', 'dining_tables', 'guest_orders', 'payment_claims', 'subscription_payments']
  loop
    execute format('create trigger log_activity after insert or update or delete on public.%I for each row execute function private.log_activity()', t);
  end loop;
end $$;

-- Newest first, 100 at a time; `before` is the last id already shown.
create function public.superadmin_logs(target uuid default null, kind text default null,
  from_day date default null, to_day date default null, before bigint default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_superadmin();
  return coalesce((select jsonb_agg(row_to_json(x) order by x.id desc) from (
    select l.id, l.at, l.table_name as "table", l.op, l.label, l.details,
      b.name as business, coalesce(m.display_name, u.email::text) as who
    from public.activity_log l
    left join public.businesses b on b.id = l.business_id
    left join public.memberships m on m.business_id = l.business_id and m.user_id = l.user_id
    left join auth.users u on u.id = l.user_id
    where (target is null or l.business_id = target)
      and (kind is null or l.table_name = kind)
      and (from_day is null or l.at >= from_day::timestamp at time zone 'Africa/Kigali')
      and (to_day is null or l.at < (to_day + 1)::timestamp at time zone 'Africa/Kigali')
      and (before is null or l.id < before)
    order by l.id desc limit 100) x), '[]');
end;
$$;
revoke all on function public.superadmin_logs from public, anon;
grant execute on function public.superadmin_logs to authenticated;
