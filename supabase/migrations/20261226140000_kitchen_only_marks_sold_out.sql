-- The "staff edit" policy lets the kitchen update a menu item so it can mark it sold out,
-- but a policy cannot limit columns: the kitchen could also change the price or the recipe.
create function private.kitchen_marks_sold_out_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if private.has_role(old.business_id, '{kitchen}')
     and not private.has_role(old.business_id, '{owner,manager}')
     and (to_jsonb(new) - array['available', 'updated_at']) is distinct from (to_jsonb(old) - array['available', 'updated_at'])
  then
    raise exception 'The kitchen can only mark a menu item sold out or available.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger kitchen_sold_out_only
before update on public.products
for each row execute function private.kitchen_marks_sold_out_only();
