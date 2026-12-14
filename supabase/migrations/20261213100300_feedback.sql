-- FinSight · Migration 14 · Feedback and support
--
-- feedback: a signed-in user can send a message and see their own messages
-- and their status. They cannot change the status or see anyone else's.
-- feedback_notes: the owner's private notes, in a separate table so users can
-- never read them. Server key (service_role) only.
--
-- APPLIED to the hosted project on 14 Dec 2026 (after review, via the Supabase MCP; migration history repaired).

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('bug', 'idea', 'question', 'other')),
  message text not null check (char_length(btrim(message)) between 5 and 2000),
  page text check (page is null or (char_length(page) <= 200 and page ~ '^/[A-Za-z0-9/_.-]*$')),
  app_version text check (app_version is null or char_length(app_version) <= 40),
  status text not null default 'new' check (status in ('new', 'triaged', 'resolved', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index feedback_user_idx on public.feedback (user_id, created_at desc);
create index feedback_status_idx on public.feedback (status, created_at desc);

create trigger feedback_set_updated_at
  before update on public.feedback
  for each row execute function private.set_updated_at();

alter table public.feedback enable row level security;
alter table public.feedback force row level security;
revoke all on public.feedback from public, anon, authenticated;
grant select on public.feedback to authenticated;
grant insert (kind, message, page, app_version) on public.feedback to authenticated;
grant select, update on public.feedback to service_role;

create policy feedback_select_own on public.feedback
  for select to authenticated using ((select auth.uid()) = user_id);
create policy feedback_insert_own on public.feedback
  for insert to authenticated with check ((select auth.uid()) = user_id and status = 'new');

create table public.feedback_notes (
  id uuid primary key default gen_random_uuid(),
  feedback_id uuid not null references public.feedback (id) on delete cascade,
  author_id uuid not null,
  note text not null check (char_length(btrim(note)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index feedback_notes_feedback_idx on public.feedback_notes (feedback_id, created_at);

alter table public.feedback_notes enable row level security;
alter table public.feedback_notes force row level security;
revoke all on public.feedback_notes from public, anon, authenticated;
grant select, insert on public.feedback_notes to service_role;
