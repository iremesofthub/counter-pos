-- A cashier can add something the menu is missing and sell it at once. It waits for an owner or
-- manager, who approves it and fills in the rest, or rejects it.
alter table public.products
  add column review text check (review in ('pending', 'approved', 'rejected')),
  add column added_by text;

-- Name, category and price only: no recipe, options, discount or photo until it is approved.
create policy "till adds for review" on public.products for insert to authenticated with check (
  private.has_role(business_id, '{cashier}')
  and review = 'pending' and available and price > 0 and discount = 0
  and recipe = '[]'::jsonb and options = '[]'::jsonb
  and image is null and sort is null and coalesce(popular, false) = false
);

-- The kitchen may edit a product (sold out), but not decide on one.
create function private.guard_review()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null
     and new.review is distinct from old.review
     and not private.has_role(new.business_id, '{owner,manager}') then
    raise exception 'Only an owner or manager can approve a product.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger guard_review before update on public.products
  for each row execute function private.guard_review();

-- Customers do not see an item until it is approved. Patched in place, like the discount was.
do $do$
declare
  def text := pg_get_functiondef('public.guest_menu(text)'::regprocedure);
  mark constant text := 'where p.business_id = t.business_id and p.available';
begin
  if strpos(def, mark) = 0 then
    raise exception 'guest_menu no longer filters as expected; add the review check by hand.';
  end if;
  execute replace(def, mark, mark || $m$ and p.review is distinct from 'pending'$m$);
end;
$do$;
