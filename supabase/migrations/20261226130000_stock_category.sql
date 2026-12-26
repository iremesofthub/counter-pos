-- What a stock item is filed under (Liquor, Beer, Supplies...), for the report tables.
alter table public.stock_items add column category text;
