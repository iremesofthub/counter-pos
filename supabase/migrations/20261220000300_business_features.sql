-- Hybrid businesses: several types and a set of switchable features per business.

alter table public.businesses
  add column types text[] not null default '{restaurant,coffee}'
    check (cardinality(types) > 0 and types <@ array['restaurant', 'coffee', 'retail', 'bar', 'supermarket']),
  add column features text[] not null default '{recipes,kitchen,reception,tables}'
    check (features <@ array['recipes', 'kitchen', 'reception', 'tables']),
  -- The reception screen shows what the kitchen marks ready.
  add constraint reception_needs_kitchen check (not ('reception' = any (features)) or 'kitchen' = any (features)),
  -- Null until an owner first saves the choice.
  add column config_at timestamptz;

-- The business area a product is sold under, for filtering.
alter table public.products
  add column area text check (area in ('restaurant', 'coffee', 'retail', 'bar', 'supermarket'));

-- Owners may still rename the business; types and features only change through the function below.
revoke update on public.businesses from authenticated;
grant update (name) on public.businesses to authenticated;

create table public.business_changes (
  id bigint generated always as identity primary key,
  business_id uuid not null references public.businesses on delete cascade,
  user_id uuid not null,
  kind text not null check (kind in ('type', 'feature')),
  key text not null,
  enabled boolean not null,
  at timestamptz not null default now()
);
create index on public.business_changes (business_id, at);

alter table public.business_changes enable row level security;
revoke all on public.business_changes from anon, authenticated;
grant select on public.business_changes to authenticated;
create policy "managers read" on public.business_changes for select to authenticated
  using (private.has_role(business_id, '{owner,manager}'));

create function public.set_business_config(target uuid, new_types text[], new_features text[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  old public.businesses;
begin
  if not private.has_role(target, '{owner}') then
    raise exception 'Only the owner can change business types and features';
  end if;
  select * into old from public.businesses where id = target for update;

  insert into public.business_changes (business_id, user_id, kind, key, enabled)
  select target, (select auth.uid()), c.kind, c.key, c.enabled from (
    select 'type' as kind, k as key, true as enabled from unnest(new_types) k where k <> all (old.types)
    union select 'type', k, false from unnest(old.types) k where k <> all (new_types)
    union select 'feature', k, true from unnest(new_features) k where k <> all (old.features)
    union select 'feature', k, false from unnest(old.features) k where k <> all (new_features)
  ) c;

  update public.businesses set types = new_types, features = new_features, config_at = now() where id = target;
end;
$$;
revoke all on function public.set_business_config from public, anon;
grant execute on function public.set_business_config to authenticated;
