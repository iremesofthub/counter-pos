-- A business with no counted stock saves a sheet with no stock lines, only the menu sold.
-- That sheet is emailed too (owner, 31 Dec 2026). A sheet with stock lines still needs a count.
create or replace function private.email_close_sheet() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (jsonb_path_exists(new.data, '$.rows[*] ? (@.closing.type() == "number")')
      or (new.data -> 'rows' = '[]'::jsonb and jsonb_path_exists(new.data, '$.menu.rows[*]')))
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
