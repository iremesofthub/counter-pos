-- The superadmin reads a business's Close day sheets. A function, like the rest of the Platform area:
-- no table policy lets the superadmin in, so their own till never receives another business's sheets.
create function public.superadmin_close_sheets(target uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_superadmin();
  return jsonb_build_object(
    -- The newest 120 saves; a day can be saved more than once.
    'sheets', coalesce((select jsonb_agg(jsonb_build_object(
      'id', s.id, 'at', (extract(epoch from s.closed_at) * 1000)::bigint, 'data', s.data) order by s.closed_at desc)
      from (select * from public.close_sheets c where c.business_id = target order by c.closed_at desc limit 120) s), '[]'),
    -- What became of the newest email of each day to the business's admin.
    'emails', coalesce((select jsonb_object_agg(e.sheet_date, jsonb_build_object(
      'to', e.recipient,
      'state', case when e.status = 'failed' or e.delivery = 'failed' then 'failed' else 'sent' end,
      'at', (extract(epoch from e.at) * 1000)::bigint))
      from (
        select distinct on (l.sheet_date) l.* from public.email_log l
        join public.business_email b on b.business_id = l.business_id and lower(b.recipient) = lower(l.recipient)
        where l.business_id = target and l.kind = 'close' and l.sheet_date is not null
        order by l.sheet_date, l.at desc
      ) e), '{}')
  );
end;
$$;
revoke all on function public.superadmin_close_sheets from public, anon;
grant execute on function public.superadmin_close_sheets to authenticated;
