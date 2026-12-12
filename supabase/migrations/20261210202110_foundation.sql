-- FinSight · Migration 1 · Foundation
-- Private helper schema, profiles, default categories, and the new-user trigger.
-- See docs/DATABASE.md.

-- ---------------------------------------------------------------------------
-- Private schema: helper functions that must never be callable through the API
-- ---------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public;

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles: one row per auth user, created by trigger
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  full_name text check (full_name is null or char_length(full_name) between 1 and 120),
  email text,
  default_currency text not null default 'INR' check (default_currency ~ '^[A-Z]{3}$'),
  timezone text not null default 'Asia/Kolkata' check (char_length(timezone) between 1 and 64),
  fiscal_year_start_month smallint not null default 4 check (fiscal_year_start_month between 1 and 12),
  date_format text not null default 'D MMM YYYY'
    check (date_format in ('D MMM YYYY', 'DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD')),
  number_format text not null default 'en-IN' check (number_format in ('en-IN', 'en-US', 'en-GB')),
  default_period text not null default 'this-month'
    check (default_period in ('this-month', 'previous-month', 'last-3-months', 'last-6-months', 'this-year', 'financial-year')),
  theme text not null default 'system' check (theme in ('light', 'dark', 'system')),
  -- AI analysis is off until the user opts in, and data sharing needs explicit consent.
  ai_enabled boolean not null default false,
  ai_provider text not null default 'anthropic' check (ai_provider in ('anthropic', 'openai')),
  ai_data_consent_at timestamptz,
  ai_retention text not null default 'none' check (ai_retention in ('none', '30_days', '90_days', 'until_deleted')),
  notification_prefs jsonb not null default '{}'::jsonb check (jsonb_typeof(notification_prefs) = 'object'),
  onboarding_step smallint not null default 1 check (onboarding_step between 1 and 7),
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ai_needs_consent check (not ai_enabled or ai_data_consent_at is not null)
);

comment on table public.profiles is 'User preferences and onboarding state. Created by trigger on auth.users insert.';

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- categories (defined here so new users get their defaults immediately)
-- ---------------------------------------------------------------------------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  category_type text not null check (category_type in ('expense', 'income')),
  parent_category_id uuid,
  colour text check (colour is null or colour ~ '^#[0-9a-fA-F]{6}$'),
  icon text check (icon is null or char_length(icon) <= 40),
  is_default boolean not null default false,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  -- (id, user_id) lets child tables prove ownership with a composite foreign key.
  constraint categories_id_user_key unique (id, user_id),
  constraint categories_parent_fk foreign key (parent_category_id, user_id)
    references public.categories (id, user_id) on delete set null (parent_category_id),
  constraint categories_not_own_parent check (parent_category_id is null or parent_category_id <> id)
);

create unique index categories_unique_name
  on public.categories (user_id, category_type, coalesce(parent_category_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));
create index categories_parent_idx on public.categories (parent_category_id);

-- Default categories from PRD §8.4, copied per user so they can be renamed or archived.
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
      ('Housing',        '#5B6CF0', 'house',         array['Rent', 'Maintenance', 'Utilities']),
      ('Food',           '#E8833A', 'utensils',      array['Groceries', 'Restaurant', 'Ordering food']),
      ('Transportation', '#2F9BD6', 'car',           array['Fuel', 'Public transportation', 'Cab', 'Vehicle maintenance']),
      ('Lifestyle',      '#C2569B', 'shopping-bag',  array['Shopping', 'Entertainment', 'Subscriptions']),
      ('Family',         '#8A63D2', 'users',         array['Parents', 'Relatives', 'Household support']),
      ('Financial',      '#6B7A90', 'landmark',      array['Loan interest', 'Bank charges', 'Insurance']),
      ('Personal',       '#16A39A', 'heart-pulse',   array['Healthcare', 'Education', 'Fitness'])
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
  select target_user, n, 'income', '#0F9D6E', 'arrow-down-left', true
  from unnest(array['Salary', 'Freelance', 'Business', 'Rental income', 'Interest', 'Dividends', 'Gifts', 'Reimbursements', 'Other income']) as n;
end;
$$;

-- ---------------------------------------------------------------------------
-- New user → profile + default categories
-- ---------------------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  display_name text := nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '');
begin
  -- full_name is display-only. It is never used for authorisation.
  insert into public.profiles (user_id, email, full_name)
  values (new.id, new.email, left(display_name, 120));

  perform private.seed_default_categories(new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

create or replace function private.sync_profile_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = new.email where user_id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row
  when (old.email is distinct from new.email)
  execute function private.sync_profile_email();

revoke execute on function private.seed_default_categories(uuid) from public;
revoke execute on function private.handle_new_user() from public;
revoke execute on function private.sync_profile_email() from public;
