-- FinSight · Migration 15 · Owner announcements
--
-- An announcement is written as a draft, then sent once: every recipient gets
-- a normal inbox notification of kind 'system' (already allowed by the
-- notifications table). dedupe_key = 'broadcast:<id>' makes a repeated send a
-- no-op per user. Push to phones is done by the server afterwards with the
-- existing web-push sender. Server key (service_role) only.
--
-- APPLIED to the hosted project on 14 Dec 2026 (after review, via the Supabase MCP; migration history repaired).

create table public.admin_broadcasts (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 140),
  body text check (body is null or char_length(body) <= 1000),
  link text check (link is null or (link ~ '^/[A-Za-z0-9/_?=&.-]*$' and link !~ '^//')),
  audience text not null default 'onboarded' check (audience in ('all', 'onboarded')),
  send_push boolean not null default false,
  status text not null default 'draft' check (status in ('draft', 'sent')),
  recipients integer not null default 0 check (recipients >= 0),
  pushed integer not null default 0 check (pushed >= 0),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index admin_broadcasts_created_idx on public.admin_broadcasts (created_at desc);

alter table public.admin_broadcasts enable row level security;
alter table public.admin_broadcasts force row level security;
revoke all on public.admin_broadcasts from public, anon, authenticated;
grant select, insert, update, delete on public.admin_broadcasts to service_role;

-- Delivers a draft to every recipient's inbox and marks it sent. Returns the
-- users who received it (for the push step). Refuses a broadcast already sent.
create or replace function public.admin_send_broadcast(p_id uuid)
returns setof uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  b public.admin_broadcasts%rowtype;
  ids uuid[];
begin
  select * into b from public.admin_broadcasts where id = p_id for update;
  if not found then
    raise exception 'That announcement no longer exists' using errcode = 'P0002';
  end if;
  if b.status <> 'draft' then
    raise exception 'This announcement was already sent' using errcode = '23514';
  end if;

  with inserted as (
    insert into public.notifications (user_id, kind, title, body, link, dedupe_key)
    select p.user_id, 'system', b.title, b.body, b.link, 'broadcast:' || b.id
      from public.profiles p
     where b.audience = 'all' or p.onboarding_completed_at is not null
    on conflict (user_id, dedupe_key) where dedupe_key is not null do nothing
    returning user_id
  )
  select coalesce(array_agg(user_id), '{}') into ids from inserted;

  update public.admin_broadcasts
     set status = 'sent', sent_at = now(), recipients = coalesce(array_length(ids, 1), 0)
   where id = b.id;

  return query select unnest(ids);
end;
$$;

revoke execute on function public.admin_send_broadcast(uuid) from public, anon, authenticated;
grant execute on function public.admin_send_broadcast(uuid) to service_role;
