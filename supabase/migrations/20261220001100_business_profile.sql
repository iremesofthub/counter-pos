-- The business's name, branch, phone, address and logo, shared by all its devices.

alter table public.businesses
  add column phone text not null default '' check (length(phone) <= 40),
  add column address text not null default '' check (length(address) <= 200),
  -- A small data URL made by the Settings screen.
  add column logo text not null default '' check (logo = '' or (logo like 'data:image/%' and length(logo) <= 400000)),
  -- Null until the owner has saved the profile once.
  add column profile_at timestamptz;

-- The new columns have no update grant, so this function is the only way to change them.
create function public.set_business_profile(
  target uuid, business_name text, branch_name text, new_phone text, new_address text, new_logo text
) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  saved_at timestamptz := now();
begin
  if not private.has_role(target, '{owner}') then
    raise exception 'Only the owner can change the business profile.';
  end if;
  if trim(business_name) = '' or trim(branch_name) = '' then
    raise exception 'The business and the branch need a name.';
  end if;
  update public.businesses
    set name = trim(business_name), phone = trim(new_phone), address = trim(new_address), logo = new_logo, profile_at = saved_at
    where id = target;
  update public.branches set name = trim(branch_name)
    where id = (select id from public.branches where business_id = target order by id limit 1);
  return saved_at;
end $$;

revoke execute on function public.set_business_profile from public, anon;
grant execute on function public.set_business_profile to authenticated;
