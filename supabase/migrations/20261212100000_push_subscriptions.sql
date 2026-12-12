-- Web push: one row per device that allowed FinSight notifications.
--
-- The browser hands the app an endpoint (a URL at Google/Apple/Mozilla's push
-- service) plus two public keys. The server needs all three to send a push.
-- None of it is a secret about the user's money, but it is personal, so each
-- user can only see and remove their own devices. The scheduled sender reads
-- every row with the service role (which bypasses RLS) and deletes endpoints
-- the push service reports as gone (404/410).
--
-- Applied to the hosted project (bkqrspmtvbdwfrovecvr) on 2026-12-12 with Barath's approval. (Supabase's default grants also give authenticated UPDATE; with no update policy RLS refuses every update.)

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) between 20 and 200),
  auth text not null check (char_length(auth) between 10 and 100),
  user_agent text check (user_agent is null or char_length(user_agent) <= 300),
  created_at timestamptz not null default now(),
  last_sent_at timestamptz
);

create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
alter table public.push_subscriptions force row level security;

create policy "push_subscriptions: read own" on public.push_subscriptions
  for select to authenticated using ((select auth.uid()) = user_id);

create policy "push_subscriptions: add own" on public.push_subscriptions
  for insert to authenticated with check ((select auth.uid()) = user_id);

create policy "push_subscriptions: remove own" on public.push_subscriptions
  for delete to authenticated using ((select auth.uid()) = user_id);

-- No update policy: a changed subscription is deleted and added again.
revoke all on public.push_subscriptions from anon;
grant select, insert, delete on public.push_subscriptions to authenticated;
