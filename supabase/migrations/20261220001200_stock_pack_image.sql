-- Stock items: keep their photo and pack details on the server too, not only on this device.
-- Table-level grants on public.stock_items already cover these columns.

alter table public.stock_items
  add column image text,
  add column pack_name text,
  add column pack_size numeric check (pack_size is null or pack_size > 0);
