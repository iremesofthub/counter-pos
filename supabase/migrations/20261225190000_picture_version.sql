-- Devices download a picture again only when its row's updated_at has changed, so a changed
-- picture must always move it, however it was written.
create or replace function private.touch_picture()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.image is distinct from old.image then
    new.updated_at := now();
  end if;
  return new;
end;
$$;

create trigger touch_picture before update of image on public.products
  for each row execute function private.touch_picture();
create trigger touch_picture before update of image on public.stock_items
  for each row execute function private.touch_picture();
