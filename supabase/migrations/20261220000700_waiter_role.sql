-- A new enum value cannot be used in the transaction that adds it, so it has its own migration.
alter type public.member_role add value if not exists 'waiter';
