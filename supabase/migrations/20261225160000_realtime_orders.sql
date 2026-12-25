-- The app listens for changes to these tables; without this nothing is ever sent.
-- Row-level security still decides who receives each row.
alter publication supabase_realtime add table public.orders, public.table_messages, public.table_calls;
