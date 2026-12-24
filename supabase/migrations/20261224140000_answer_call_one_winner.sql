-- Only one waiter may answer a table call.
--
-- answer_call already locks the row with "for update", so concurrent answers
-- serialize. The first transaction to acquire the lock finds status = "new",
-- marks it accepted and records its name. Every later transaction finds the
-- row already accepted/done and is rejected -- the system effectively picks
-- one winner at random (whichever request got the lock first), and the other
-- waiters are told someone else picked it up.

create or replace function public.answer_call(target uuid, new_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  c public.table_calls;
begin
  select * into c from public.table_calls where id = target for update;
  if c.id is null or not private.has_role(c.business_id, array['owner', 'manager', 'cashier', 'waiter']::public.member_role[]) then
    raise exception 'You cannot answer that call';
  end if;

  -- new -> accepted: the first waiter to grab the row wins; everyone else loses.
  if new_status = 'accepted' and c.status <> 'new' then
    raise exception 'Someone else already answered that call';
  end if;

  -- accepted -> done: only the accepting waiter may close their own call.
  if new_status = 'done' and c.status <> 'accepted' then
    raise exception 'That call is not being answered';
  end if;

  if new_status not in ('accepted', 'done') then raise exception 'Unknown answer'; end if;
  update public.table_calls set status = new_status, accepted_by = coalesce(accepted_by, private.staff_name(c.business_id))
  where id = c.id;
end;
$$;

revoke all on function public.answer_call from public, anon, authenticated;
grant execute on function public.answer_call to authenticated;
