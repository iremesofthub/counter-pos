-- VAT is removed (owner, 26 Dec 2026). Menu (QR) orders were the only place it was worked out.
-- orders.tax stays, always 0, so devices on an older version still sync. Past sales are not changed.
do $$
declare
  old text := pg_get_functiondef('private.accept_guest_order(uuid, text, text, uuid)'::regprocedure);
  new text := replace(old, 'round(g.total - g.total / 1.18)', '0');
begin
  if new = old then raise exception 'The VAT calculation was not found'; end if;
  execute new;
end;
$$;
