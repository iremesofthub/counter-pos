-- Extra business details the Proforma invoice receipt prints (second address line, TIN,
-- MoMo Pay, EBM contact), shared by all the business's devices.

alter table public.businesses
  add column receipt_info jsonb not null default '{}'
    check (jsonb_typeof(receipt_info) = 'object' and length(receipt_info::text) <= 1000);

-- No update grant on the column, so this function is the only way to change it.
create function public.set_receipt_info(target uuid, info jsonb)
returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  saved_at timestamptz := clock_timestamp();
begin
  if not private.has_role(target, '{owner}') then
    raise exception 'Only the owner can change the business profile.';
  end if;
  update public.businesses set receipt_info = info, profile_at = saved_at where id = target;
  return saved_at;
end $$;

revoke execute on function public.set_receipt_info from public, anon;
grant execute on function public.set_receipt_info to authenticated;
