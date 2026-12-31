-- A cashier with stock access adds stock from the Add product page, so switching that page off
-- has to refuse it on the server too. Owners and managers add stock from the Stock page.
alter policy "page limit add" on public.stock_items with check (
  case when private.has_role(business_id, '{cashier}') then not private.pages_hidden(business_id, '{/new-product}')
  else not private.pages_hidden(business_id, '{/stock}') end);
alter policy "page limit add" on public.stock_levels with check (
  case when private.has_role(business_id, '{cashier}') then not private.pages_hidden(business_id, '{/new-product}')
  else not private.pages_hidden(business_id, '{/stock}') end);
