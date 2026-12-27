-- Phone-number and username sign-ups use stand-in addresses that cannot receive mail,
-- so they are confirmed as they are created. Real email addresses still need confirming.
-- Keep the pattern in step with web/src/lib/login.ts.
create function private.confirm_handle()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.email ~ '@(phone|user)\.counter-pos-neon\.vercel\.app$' then
    new.email_confirmed_at := coalesce(new.email_confirmed_at, now());
  end if;
  return new;
end;
$$;

revoke all on function private.confirm_handle from public;

create trigger confirm_handle before insert on auth.users
for each row execute function private.confirm_handle();
