-- A floor map of the tables, and short messages between a table and the staff.

alter table public.dining_tables
  add column area text not null default '' check (length(area) <= 30),
  -- Place on the floor map, in percent of its width and height. Null until placed.
  add column pos_x smallint check (pos_x between 0 and 100),
  add column pos_y smallint check (pos_y between 0 and 100);

-- The "managers edit" policy already limits who may change a table.
grant update (area, pos_x, pos_y) on public.dining_tables to authenticated;

create table public.table_messages (
  business_id uuid not null references public.businesses on delete cascade,
  id uuid primary key default gen_random_uuid(),
  table_id uuid not null references public.dining_tables on delete cascade,
  -- Chosen by the customer's phone, so the next people at a table never see it.
  chat uuid not null,
  from_staff boolean not null,
  sender text not null default '',
  body text not null check (length(body) between 1 and 200),
  created_at timestamptz not null default now()
);
create index on public.table_messages (business_id, created_at);
create index on public.table_messages (table_id, created_at);
create index on public.table_messages (chat, created_at);

alter table public.table_messages enable row level security;
revoke all on public.table_messages from anon, authenticated;
-- Written only by the functions below.
grant select on public.table_messages to authenticated;
create policy "serving staff read" on public.table_messages for select to authenticated
  using (private.has_role(business_id, array['owner', 'manager', 'cashier', 'waiter']::public.member_role[]));

create function public.guest_message(table_code text, chat_id uuid, body text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  t public.dining_tables := private.guest_table(table_code);
  clean text := left(trim(coalesce(body, '')), 200);
begin
  if chat_id is null or clean = '' then raise exception 'Write a message first.'; end if;
  -- One at a time per table, so the limits cannot be raced.
  perform pg_advisory_xact_lock(hashtextextended(t.id::text, 2));
  if (select count(*) from public.table_messages m where m.table_id = t.id and not m.from_staff and m.created_at > now() - interval '1 minute') >= 5 then
    raise exception 'Please wait a moment before writing again.';
  end if;
  if (select count(*) from public.table_messages m where m.table_id = t.id and not m.from_staff and m.created_at > now() - interval '1 hour') >= 40 then
    raise exception 'Too many messages from this table. Please call a waiter.';
  end if;
  insert into public.table_messages (business_id, table_id, chat, from_staff, body)
  values (t.business_id, t.id, chat_id, false, clean);
end;
$$;

create function public.guest_messages(table_code text, chat_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  t public.dining_tables := private.guest_table(table_code);
begin
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', m.id, 'fromStaff', m.from_staff, 'sender', m.sender, 'body', m.body, 'at', m.created_at) order by m.created_at)
    from (select * from public.table_messages x
      where x.table_id = t.id and x.chat = chat_id and x.created_at > now() - interval '12 hours'
      order by x.created_at desc limit 50) m), '[]'::jsonb);
end;
$$;

create function public.reply_message(chat_id uuid, body text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  last public.table_messages;
  clean text := left(trim(coalesce(body, '')), 200);
begin
  select * into last from public.table_messages m where m.chat = chat_id and not m.from_staff order by m.created_at desc limit 1;
  if last.id is null or not private.has_role(last.business_id, array['owner', 'manager', 'cashier', 'waiter']::public.member_role[]) then
    raise exception 'You cannot answer that message';
  end if;
  if clean = '' then raise exception 'Write a message first'; end if;
  insert into public.table_messages (business_id, table_id, chat, from_staff, sender, body)
  values (last.business_id, last.table_id, chat_id, true, coalesce(private.staff_name(last.business_id), ''), clean);
end;
$$;

revoke all on function public.guest_message, public.guest_messages, public.reply_message from public, anon, authenticated;
grant execute on function public.guest_message, public.guest_messages to anon, authenticated;
grant execute on function public.reply_message to authenticated;
