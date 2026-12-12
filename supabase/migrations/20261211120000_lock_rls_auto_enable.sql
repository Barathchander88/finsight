-- FinSight · Migration 5 · Lock Supabase's rls_auto_enable() helper
-- New Supabase projects ship public.rls_auto_enable() (SECURITY DEFINER), and
-- anon/authenticated could call it via /rest/v1/rpc. It is meant to run only as
-- an event trigger, so remove direct EXECUTE. The trigger keeps working.
-- Guarded so it is a no-op where the function does not exist (e.g. PGlite tests).
-- Applied to project bkqrspmtvbdwfrovecvr on 2026-12-11 with Barath's approval.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;
