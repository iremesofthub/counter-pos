-- Owner's decision (2026-12-27): no verification at sign-up for now; it will come later.
-- Every new account is confirmed as it is created. To bring email confirmation back,
-- restore the address test from 20261226200000_confirm_handle_signups.sql.
create or replace function private.confirm_handle()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.email is not null then
    new.email_confirmed_at := coalesce(new.email_confirmed_at, now());
  end if;
  return new;
end;
$$;
