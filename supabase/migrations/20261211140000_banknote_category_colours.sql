-- Banknote category colours.
--
-- 1. New users: private.seed_default_categories now gives the default
--    categories the banknote palette (docs/DESIGN_DIRECTION.md), matching
--    src/lib/data/default-categories.ts. Same body as the foundation
--    migration apart from the colours. `create or replace` keeps the
--    existing privileges (execute stays revoked from public).
-- 2. Existing users: a default category is recoloured ONLY while it still
--    has its original seed colour. A colour the user picked is left alone.
--
-- Applied to the hosted project (bkqrspmtvbdwfrovecvr) on 2026-12-11 with Barath's approval.

create or replace function private.seed_default_categories(target_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  parent_id uuid;
  grp record;
  child text;
begin
  for grp in
    select * from (values
      ('Housing',        '#1F8FC6', 'house',         array['Rent', 'Maintenance', 'Utilities']),
      ('Food',           '#A3522A', 'utensils',      array['Groceries', 'Restaurant', 'Ordering food']),
      ('Transportation', '#6A58B8', 'car',           array['Fuel', 'Public transportation', 'Cab', 'Vehicle maintenance']),
      ('Lifestyle',      '#B8236F', 'shopping-bag',  array['Shopping', 'Entertainment', 'Subscriptions']),
      ('Family',         '#A87C00', 'users',         array['Parents', 'Relatives', 'Household support']),
      ('Financial',      '#7E8279', 'landmark',      array['Loan interest', 'Bank charges', 'Insurance']),
      ('Personal',       '#5E8A1A', 'heart-pulse',   array['Healthcare', 'Education', 'Fitness'])
    ) as t(name, colour, icon, children)
  loop
    insert into public.categories (user_id, name, category_type, colour, icon, is_default)
    values (target_user, grp.name, 'expense', grp.colour, grp.icon, true)
    returning id into parent_id;

    foreach child in array grp.children loop
      insert into public.categories (user_id, name, category_type, parent_category_id, colour, is_default)
      values (target_user, child, 'expense', parent_id, grp.colour, true);
    end loop;
  end loop;

  insert into public.categories (user_id, name, category_type, colour, icon, is_default)
  select target_user, n, 'income', '#5E8A1A', 'arrow-down-left', true
  from unnest(array['Salary', 'Freelance', 'Business', 'Rental income', 'Interest', 'Dividends', 'Gifts', 'Reimbursements', 'Other income']) as n;
end;
$$;

-- Recolour existing default categories that still carry the old seed colour.
update public.categories c
set colour = m.new_colour
from (values
  ('expense', '#5B6CF0', '#1F8FC6'),  -- Housing
  ('expense', '#E8833A', '#A3522A'),  -- Food
  ('expense', '#2F9BD6', '#6A58B8'),  -- Transportation
  ('expense', '#C2569B', '#B8236F'),  -- Lifestyle
  ('expense', '#8A63D2', '#A87C00'),  -- Family
  ('expense', '#6B7A90', '#7E8279'),  -- Financial
  ('expense', '#16A39A', '#5E8A1A'),  -- Personal
  ('income',  '#0F9D6E', '#5E8A1A')   -- every income category
) as m(category_type, old_colour, new_colour)
where c.is_default
  and c.category_type::text = m.category_type
  and upper(c.colour) = m.old_colour;
