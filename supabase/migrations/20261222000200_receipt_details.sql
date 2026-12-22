-- Optional receipt details captured when a sale is paid by card or by a named customer.
alter table public.orders
  add column received_by text,
  add column card_last4 text,
  add column card_auth text,
  add column card_ref text;
