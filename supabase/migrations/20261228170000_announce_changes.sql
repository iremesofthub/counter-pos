-- Devices are told when something changes, instead of asking every few seconds.
-- The message carries only the table's name; devices then read the data under their own rules.
create function private.announce_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
begin
  begin
    perform realtime.send(
      jsonb_build_object('table', coalesce(r ->> 'table_name', tg_table_name)),
      'change', 'changes:' || (r ->> 'business_id'), true);
  exception when others then
    raise warning 'announce change: %', sqlerrm;
  end;
  return null;
end;
$$;
revoke all on function private.announce_change from public, anon, authenticated;

-- activity_log gets a row only for a real change, so it is the one place to listen.
create trigger announce after insert on public.activity_log for each row execute function private.announce_change();
create trigger announce after insert or update or delete on public.table_calls for each row execute function private.announce_change();
create trigger announce after insert or update or delete on public.table_messages for each row execute function private.announce_change();

-- Only people who work in a business can hear it.
create policy "members hear their business change" on realtime.messages for select to authenticated
using (exists (select 1 from public.memberships m
  where m.user_id = (select auth.uid()) and 'changes:' || m.business_id = (select realtime.topic())));
