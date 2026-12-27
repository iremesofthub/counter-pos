-- A manager may set the payment details printed on receipts (TIN and MoMo Pay).
-- Everything else in receipt_info stays the owner's.
create or replace function public.set_receipt_info(target uuid, info jsonb)
returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  saved_at timestamptz := clock_timestamp();
begin
  if private.has_role(target, '{owner}') then
    update public.businesses set receipt_info = info, profile_at = saved_at where id = target;
  elsif private.has_role(target, '{manager}') then
    update public.businesses
      set receipt_info = receipt_info || (
            select coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
            from jsonb_each(info) where key in ('tin', 'momoCode', 'momoName')),
          profile_at = saved_at
      where id = target;
  else
    raise exception 'Only the owner or a manager can change the receipt details.';
  end if;
  return saved_at;
end $$;
