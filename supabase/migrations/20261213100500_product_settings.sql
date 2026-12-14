-- FinSight · Migration 16 · Product settings (owner switches)
--
-- A small key/value table for app-wide switches the owner changes from
-- /admin/settings. The app server reads it with the server key; if it cannot
-- be read, the app behaves exactly as before this migration (banner off,
-- sign-ups open, AI and push decided by their env vars).
-- Server key (service_role) only.
--
-- APPLIED to the hosted project on 14 Dec 2026 (after review, via the Supabase MCP; migration history repaired).

create table public.product_settings (
  key text primary key check (key in ('announcement_banner', 'signups_open', 'ai_paused', 'push_paused')),
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  constraint product_settings_value_shape check (
    case key
      when 'announcement_banner' then jsonb_typeof(value) = 'object'
        and jsonb_typeof(value -> 'enabled') = 'boolean'
        and jsonb_typeof(value -> 'message') = 'string'
        and char_length(value ->> 'message') <= 280
        and (value ->> 'tone') in ('info', 'warning')
      else jsonb_typeof(value) = 'boolean'
    end
  )
);

alter table public.product_settings enable row level security;
alter table public.product_settings force row level security;
revoke all on public.product_settings from public, anon, authenticated;
grant select, insert, update on public.product_settings to service_role;

insert into public.product_settings (key, value) values
  ('announcement_banner', '{"enabled": false, "message": "", "tone": "info"}'),
  ('signups_open', 'true'),
  ('ai_paused', 'false'),
  ('push_paused', 'false');
