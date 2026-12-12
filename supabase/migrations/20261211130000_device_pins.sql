-- FinSight · Migration 6 · Device PIN (app lock)
-- "Sign in once per phone, then a 4-digit PIN opens the app."
-- A PIN belongs to one user on one device. The device is identified by the
-- sha256 of a random id kept in an httpOnly cookie (fs_device), never by the
-- raw id. The PIN is stored only as a bcrypt hash and is never readable through
-- the Data API: users may see that a PIN exists (and whether it is locked) and
-- may delete it, but every write goes through the three functions below.
-- After 5 wrong PINs the row is locked; only a full sign-in followed by setting
-- a new PIN unlocks it again.
-- See docs/SECURITY.md ("App lock") and docs/DATABASE.md (Migration 6).
-- Applied to project bkqrspmtvbdwfrovecvr on 2026-12-11 via the MCP, with Barath's approval.

create extension if not exists pgcrypto with schema extensions;

create table public.device_pins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  device_id_hash text not null check (device_id_hash ~ '^[0-9a-f]{64}$'),
  pin_hash text not null,
  failed_attempts smallint not null default 0 check (failed_attempts between 0 and 5),
  locked_at timestamptz,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  constraint device_pins_user_device_key unique (user_id, device_id_hash)
);

comment on table public.device_pins is
  'App-lock PIN per user and device. Written only by set_device_pin/verify_device_pin/remove_device_pin.';

alter table public.device_pins enable row level security;
alter table public.device_pins force row level security;

create policy device_pins_select_own on public.device_pins
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy device_pins_delete_own on public.device_pins
  for delete to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.device_pins from anon, authenticated;
-- Never the hash: column-level SELECT only.
grant select (id, user_id, device_id_hash, failed_attempts, locked_at, created_at, last_used_at)
  on public.device_pins to authenticated;
grant delete on public.device_pins to authenticated;

-- ---------------------------------------------------------------------------
-- set_device_pin: create or replace this device's PIN (also clears a lock).
-- ---------------------------------------------------------------------------
create or replace function public.set_device_pin(p_device text, p_pin text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Sign in to set a PIN.' using errcode = '42501';
  end if;
  if p_device is null or p_device !~ '^[0-9a-f]{64}$' then
    raise exception 'This device could not be identified. Reload and try again.' using errcode = '23514';
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{4}$' then
    raise exception 'Use exactly 4 digits.' using errcode = '23514';
  end if;
  -- Trivial PINs: all the same digit, or a straight run up or down.
  if p_pin ~ '^(\d)\1{3}$'
     or p_pin in ('0123', '1234', '2345', '3456', '4567', '5678', '6789',
                  '3210', '4321', '5432', '6543', '7654', '8765', '9876') then
    raise exception 'That PIN is too easy to guess. Choose another.' using errcode = '23514';
  end if;

  insert into public.device_pins as d (user_id, device_id_hash, pin_hash)
  values (uid, p_device, extensions.crypt(p_pin, extensions.gen_salt('bf', 8)))
  on conflict (user_id, device_id_hash) do update
    set pin_hash = excluded.pin_hash,
        failed_attempts = 0,
        locked_at = null,
        created_at = now(),
        last_used_at = null;
end;
$$;

-- ---------------------------------------------------------------------------
-- verify_device_pin: 'ok' | 'wrong:<tries left>' | 'locked' | 'none'
-- The row is locked FOR UPDATE so parallel guesses are counted one by one.
-- ---------------------------------------------------------------------------
create or replace function public.verify_device_pin(p_device text, p_pin text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  rec public.device_pins%rowtype;
  attempts smallint;
begin
  if uid is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;

  select * into rec
  from public.device_pins
  where user_id = uid and device_id_hash = p_device
  for update;

  if not found then
    return 'none';
  end if;
  if rec.locked_at is not null then
    return 'locked';
  end if;

  if p_pin is not null and p_pin ~ '^[0-9]{4}$' and extensions.crypt(p_pin, rec.pin_hash) = rec.pin_hash then
    update public.device_pins
      set failed_attempts = 0, last_used_at = now()
      where id = rec.id;
    return 'ok';
  end if;

  attempts := rec.failed_attempts + 1;
  if attempts >= 5 then
    update public.device_pins
      set failed_attempts = 5, locked_at = now()
      where id = rec.id;
    return 'locked';
  end if;

  update public.device_pins set failed_attempts = attempts where id = rec.id;
  return 'wrong:' || (5 - attempts)::text;
end;
$$;

-- ---------------------------------------------------------------------------
-- remove_device_pin: turn the app lock off on this device.
-- ---------------------------------------------------------------------------
create or replace function public.remove_device_pin(p_device text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  delete from public.device_pins where user_id = uid and device_id_hash = p_device;
end;
$$;

alter function public.set_device_pin(text, text) owner to postgres;
alter function public.verify_device_pin(text, text) owner to postgres;
alter function public.remove_device_pin(text) owner to postgres;

revoke execute on function public.set_device_pin(text, text) from public, anon;
revoke execute on function public.verify_device_pin(text, text) from public, anon;
revoke execute on function public.remove_device_pin(text) from public, anon;
grant execute on function public.set_device_pin(text, text) to authenticated;
grant execute on function public.verify_device_pin(text, text) to authenticated;
grant execute on function public.remove_device_pin(text) to authenticated;
