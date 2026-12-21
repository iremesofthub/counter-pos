-- Staff accounts: single-use invite links, a PIN per person, and tighter rules per role.

alter table public.memberships
  add column display_name text,
  add column pin_hash text,
  add column created_at timestamptz not null default now();

-- PIN hashes leave the database only through staff_list, which decides who may see which.
revoke select on public.memberships from authenticated;
grant select (business_id, user_id, role, display_name) on public.memberships to authenticated;

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  role public.member_role not null check (role <> 'owner'),
  token_hash text not null unique,
  created_by uuid not null,
  expires_at timestamptz not null default now() + interval '7 days',
  used_by uuid,
  used_at timestamptz
);
create index on public.invitations (business_id);
alter table public.invitations enable row level security;
revoke all on public.invitations from anon, authenticated;

create function private.my_role(target uuid)
returns public.member_role language sql stable security definer set search_path = '' as $$
  select m.role from public.memberships m where m.business_id = target and m.user_id = (select auth.uid());
$$;

-- Owners manage everyone but owners; managers manage cashiers and kitchen.
create function private.manages(mine public.member_role, theirs public.member_role)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce((mine = 'owner' and theirs <> 'owner') or (mine = 'manager' and theirs in ('cashier', 'kitchen')), false);
$$;

create function private.token_hash(token text)
returns text language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(token, 'utf8')), 'hex');
$$;

create function public.create_invite(target uuid, invite_role public.member_role)
returns text language plpgsql security definer set search_path = '' as $$
declare
  token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not private.manages(private.my_role(target), invite_role) then
    raise exception 'You cannot invite that role';
  end if;
  insert into public.invitations (business_id, role, token_hash, created_by)
  values (target, invite_role, private.token_hash(token), (select auth.uid()));
  return token;
end;
$$;

create function public.invite_info(token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  found jsonb;
begin
  select jsonb_build_object('business', b.name, 'role', i.role) into found
  from public.invitations i join public.businesses b on b.id = i.business_id
  where i.token_hash = private.token_hash(token) and i.used_at is null and i.expires_at > now();
  if found is null then
    raise exception 'This invite link has been used or has expired';
  end if;
  return found;
end;
$$;

create function public.accept_invite(token text, person_name text, pin text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  invite public.invitations;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in first';
  end if;
  if exists (select 1 from public.memberships m where m.user_id = (select auth.uid())) then
    raise exception 'This account already belongs to a business';
  end if;
  if length(trim(person_name)) = 0 or pin !~ '^[0-9a-f]{32}:[0-9a-f]{64}$' then
    raise exception 'Enter your name and a PIN';
  end if;
  select * into invite from public.invitations i
  where i.token_hash = private.token_hash(token) and i.used_at is null and i.expires_at > now() for update;
  if invite.id is null then
    raise exception 'This invite link has been used or has expired';
  end if;
  insert into public.memberships (business_id, user_id, role, display_name, pin_hash)
  values (invite.business_id, (select auth.uid()), invite.role, trim(person_name), pin);
  update public.invitations set used_by = (select auth.uid()), used_at = now() where id = invite.id;
  return invite.business_id;
end;
$$;

create function public.set_pin(target uuid, person_name text, pin text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if length(trim(person_name)) = 0 or pin !~ '^[0-9a-f]{32}:[0-9a-f]{64}$' then
    raise exception 'Enter your name and a PIN';
  end if;
  update public.memberships set display_name = trim(person_name), pin_hash = pin
  where business_id = target and user_id = (select auth.uid());
  if not found then
    raise exception 'Not your business';
  end if;
end;
$$;

-- A PIN hash is given only to an account that may act as that person, so a
-- cashier's account never receives the owner's.
create function public.staff_list(target uuid)
returns table (user_id uuid, name text, role public.member_role, email text, pin_hash text)
language plpgsql stable security definer set search_path = '' as $$
declare
  mine public.member_role := private.my_role(target);
begin
  if mine is null then
    raise exception 'Not your business';
  end if;
  return query
  select m.user_id, coalesce(m.display_name, split_part(u.email, '@', 1)), m.role,
    case when mine in ('owner', 'manager') then u.email::text end,
    case when m.user_id = (select auth.uid()) or mine = 'owner'
      or (mine = 'manager' and m.role <> 'owner')
      or (mine = 'cashier' and m.role in ('cashier', 'kitchen'))
      or (mine = 'kitchen' and m.role = 'kitchen') then m.pin_hash end
  from public.memberships m join auth.users u on u.id = m.user_id
  where m.business_id = target
  order by m.role, m.created_at;
end;
$$;

create function public.set_staff_role(target uuid, member uuid, new_role public.member_role)
returns void language plpgsql security definer set search_path = '' as $$
declare
  old_role public.member_role;
begin
  select m.role into old_role from public.memberships m where m.business_id = target and m.user_id = member;
  if not (private.manages(private.my_role(target), old_role) and private.manages(private.my_role(target), new_role)) then
    raise exception 'You cannot change that person';
  end if;
  update public.memberships set role = new_role where business_id = target and user_id = member;
end;
$$;

create function public.remove_staff(target uuid, member uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.manages(private.my_role(target),
    (select m.role from public.memberships m where m.business_id = target and m.user_id = member)) then
    raise exception 'You cannot remove that person';
  end if;
  delete from public.memberships where business_id = target and user_id = member;
end;
$$;

revoke all on function private.my_role, private.manages, private.token_hash from public;
revoke all on function public.create_invite, public.invite_info, public.accept_invite, public.set_pin,
  public.staff_list, public.set_staff_role, public.remove_staff from public, anon;
grant execute on function public.create_invite, public.invite_info, public.accept_invite, public.set_pin,
  public.staff_list, public.set_staff_role, public.remove_staff to authenticated;

-- A cashier's account records sales only: purchases, wastage and counts are for managers.
drop policy "staff add" on public.stock_movements;
create policy "staff add" on public.stock_movements for insert to authenticated with check (
  private.has_role(business_id, '{owner,manager}') or (reason = 'sale' and private.has_role(business_id, '{cashier}')));
