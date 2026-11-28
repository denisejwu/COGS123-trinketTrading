-- =====================================================================
-- 0011_host_account.sql
-- The HOST account runs the session: sign in with the name HOST (capital
-- letters) and leave "School or city" empty, and you can start and end
-- EVERY event. (Event creators can still run their own events.)
-- Replaces 0010's "claim the host on the QR screen", so regular people
-- never see host buttons for the starter events.
-- Note: accounts are name-only (no passwords), so anyone who types
-- exactly HOST with no school gets these powers too.
-- Run after 0010.
-- =====================================================================

-- Is this the HOST account? (Defaults to the logged-in user.)
create or replace function public.is_host_account(p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = p_user
      and p.display_name = 'HOST'
      and coalesce(trim(p.location), '') = ''
  );
$$;
revoke execute on function public.is_host_account(uuid) from public, anon;
grant execute on function public.is_host_account(uuid) to authenticated;

-- Who can start / end / reveal an event: the HOST account, or the
-- person who created (or was given) the event.
create or replace function public.can_host_event(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.events e
    where e.id = p_event_id
      and (coalesce(e.host_id, e.created_by) = auth.uid() or public.is_host_account())
  );
$$;

-- Claiming a host on the QR screen is replaced by the HOST account.
drop function if exists public.claim_event_host(uuid);

-- Undo any "Host this" claims made with 0010, so only the HOST account
-- (and people running events they created) control events.
update public.events set host_id = null where host_id is not null;
