-- Merge Jameson (shot) and Jameson (bottle) into one Jameson product with
-- Shot + Bottle choices. The bottle contains 25 shots (pack_size = 25 on the
-- jameson stock item). Past orders are kept intact: the old separate products
-- are marked unavailable so they no longer appear on the menu, while the
-- combined Jameson product takes their place.

do $$
declare
  v_business_id uuid;
begin
  select business_id into v_business_id
  from public.products
  where id = 'jameson'
  limit 1;

  -- Update Jameson (shot) -> Jameson with Shot + Bottle choices.
  -- Each choice carries its own recipe (read from the stock item, not hard-coded
  -- in application logic). Shot = 1 shot, Bottle = 25 shots = pack_size.
  update public.products
  set name = 'Jameson',
      options = jsonb_build_array(
        jsonb_build_object(
          'name', 'Serve',
          'required', true,
          'pricing', 'full',
          'choices', jsonb_build_array(
            jsonb_build_object(
              'name', 'Shot',
              'price', 0,
              'amount', 8000,
              'recipe', jsonb_build_array(jsonb_build_object('stockId', 'jameson', 'qty', 1))
            ),
            jsonb_build_object(
              'name', 'Bottle',
              'price', 72000,
              'amount', 80000,
              'recipe', jsonb_build_array(jsonb_build_object('stockId', 'jameson', 'qty', 25))
            )
          )
        )
      ),
      recipe = jsonb_build_array(jsonb_build_object('stockId', 'jameson', 'qty', 1)),
      price = 8000,
      updated_at = now()
  where id = 'jameson' and business_id = v_business_id;

  -- Mark Jameson (bottle) as unavailable. Kept so past orders referencing it
  -- stay readable; it simply no longer appears on the menu.
  update public.products
  set available = false,
      updated_at = now()
  where id = 'jameson-bottle' and business_id = v_business_id;
end $$;
