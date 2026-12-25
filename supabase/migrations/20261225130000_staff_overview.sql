-- Staff page: everything about one person, and the invite links still waiting.

create function private.effective_name(target uuid, member uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(m.display_name, split_part(u.email, '@', 1))
  from public.memberships m join auth.users u on u.id = m.user_id
  where m.business_id = target and m.user_id = member;
$$;

-- Owners see everyone; managers see themselves and the people they manage.
create function public.staff_overview(target uuid, member uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  mine public.member_role := private.my_role(target);
  theirs public.member_role;
  who text;
  since timestamptz := now() - interval '30 days';
begin
  select m.role into theirs from public.memberships m where m.business_id = target and m.user_id = member;
  if theirs is null or not coalesce(mine = 'owner' or (mine = 'manager'
    and (member = (select auth.uid()) or private.manages(mine, theirs))), false) then
    raise exception 'You cannot view that person';
  end if;
  -- Sales, stock changes and table calls record the person's name, not their account.
  who := private.effective_name(target, member);

  return jsonb_build_object(
    'joined_at', (select m.created_at from public.memberships m where m.business_id = target and m.user_id = member),
    'last_sign_in_at', (select u.last_sign_in_at from auth.users u where u.id = member),
    'invited_by', (select private.effective_name(target, i.created_by) from public.invitations i
      where i.business_id = target and i.used_by = member order by i.used_at desc limit 1),
    'shared_name', (select count(*) > 1 from public.memberships m
      where m.business_id = target and private.effective_name(target, m.user_id) = who),
    'sales', (select jsonb_build_object(
        'count_30', count(*) filter (where o.status = 'paid' and o.created_at >= since),
        'total_30', coalesce(sum(o.total) filter (where o.status = 'paid' and o.created_at >= since), 0),
        'count_all', count(*) filter (where o.status = 'paid'),
        'total_all', coalesce(sum(o.total) filter (where o.status = 'paid'), 0),
        'open', count(*) filter (where o.status = 'open'),
        'voided', count(*) filter (where o.status = 'void'),
        'last_at', max(o.created_at))
      from public.orders o where o.business_id = target and o.cashier = who),
    'recent_sales', (select coalesce(jsonb_agg(s order by s.created_at desc), '[]'::jsonb) from (
      select o.id, o.receipt_no, o.created_at, o.total, o.status from public.orders o
      where o.business_id = target and o.cashier = who order by o.created_at desc limit 8) s),
    'stock_changes_30', (select count(*) from public.stock_movements v
      where v.business_id = target and v."by" = who and v.at >= since),
    'recent_stock', (select coalesce(jsonb_agg(s order by s.at desc), '[]'::jsonb) from (
      select v.id, v.at, v.reason, v.qty, i.name as item from public.stock_movements v
      left join public.stock_items i on i.business_id = v.business_id and i.id = v.stock_id
      where v.business_id = target and v."by" = who order by v.at desc limit 8) s),
    'calls_30', (select count(*) from public.table_calls c
      where c.business_id = target and c.accepted_by = who and c.created_at >= since)
  );
end;
$$;

-- Invite links not yet used. The link itself cannot be shown again: only its hash is kept.
create function public.staff_invites(target uuid)
returns table (id uuid, role public.member_role, expires_at timestamptz, invited_by text)
language plpgsql stable security definer set search_path = '' as $$
declare
  mine public.member_role := private.my_role(target);
begin
  if not coalesce(mine in ('owner', 'manager'), false) then
    raise exception 'Not your business';
  end if;
  return query
  select i.id, i.role, i.expires_at, private.effective_name(target, i.created_by)
  from public.invitations i
  where i.business_id = target and i.used_at is null and i.expires_at > now() and private.manages(mine, i.role)
  order by i.expires_at desc;
end;
$$;

-- Ends the link without deleting the record.
create function public.cancel_invite(target uuid, invite uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.invitations i set expires_at = now()
  where i.id = invite and i.business_id = target and i.used_at is null
    and private.manages(private.my_role(target), i.role);
  if not found then
    raise exception 'You cannot cancel that invite';
  end if;
end;
$$;

revoke all on function private.effective_name from public;
revoke all on function public.staff_overview, public.staff_invites, public.cancel_invite from public, anon;
grant execute on function public.staff_overview, public.staff_invites, public.cancel_invite to authenticated;
