-- The app no longer sends a tax figure with a sale (owner, 26 Dec 2026).
-- The column stays, unused, so devices on an older version can still sync.
alter table public.orders alter column tax set default 0;
