-- FinSight · Migration 7 · Live notifications
-- Adds public.notifications to the supabase_realtime publication so the bell
-- receives new rows instantly (postgres_changes). Realtime applies the table's
-- RLS policies to every subscriber, so each user only ever receives their own
-- rows; anon has no access to the table at all.
-- Guarded: a no-op where the publication doesn't exist (e.g. PGlite tests) or
-- the table is already published. Changes no data.
-- Applied to project bkqrspmtvbdwfrovecvr on 2026-12-11 via the MCP, with Barath's approval.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
     ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end;
$$;
