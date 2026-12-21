alter table public.orders add column discount integer check (discount >= 0), add column note text;
alter table public.products add column image text, add column popular boolean, add column sort integer;
