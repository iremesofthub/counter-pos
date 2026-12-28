-- A saved Close day sheet with closing counts is emailed to the business's report address
-- (owner, 27 Dec 2026). Done here, not on the till, so a sheet saved offline is sent when it syncs.
alter table public.email_log drop constraint email_log_kind_check;
alter table public.email_log add constraint email_log_kind_check
  check (kind in ('test', 'daily', 'weekly', 'monthly', 'low_stock', 'close'));

create function private.email_close_sheet() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if jsonb_path_exists(new.data, '$.rows[*] ? (@.closing.type() == "number")')
     and exists (select 1 from public.business_email e where e.business_id = new.business_id and e.recipient <> '') then
    perform net.http_post(
      url := 'https://rmqqbtxhaqpmbvhxmczs.supabase.co/functions/v1/stock-email',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', (select secret from public.cron_auth where id = true)
      ),
      body := jsonb_build_object('action', 'close', 'businessId', new.business_id, 'sheetId', new.id)
    );
  end if;
  return new;
exception when others then
  -- The sheet matters more than the email.
  raise warning 'close sheet email not queued: %', sqlerrm;
  return new;
end;
$$;
revoke all on function private.email_close_sheet() from public, anon, authenticated;

create trigger email_close_sheet after insert on public.close_sheets
  for each row execute function private.email_close_sheet();
