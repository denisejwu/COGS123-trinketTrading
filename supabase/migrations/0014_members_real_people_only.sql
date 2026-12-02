-- =====================================================================
-- 0014_members_real_people_only.sql
-- A room's members (the member count, "people in the room" on the QR
-- screen) and an event's "who's going" are REAL people only. The practice
-- trader (Mochi) still has items, offers and event entries, but isn't
-- listed as a member or as going. Nothing Mochi does needs membership:
-- every membership check is about the signed-in person.
-- Run after 0013.
-- =====================================================================

-- Skip any membership / RSVP row for a practice trader, however it's
-- added (seed, practice events, ...).
create or replace function public.skip_practice_trader_rows()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.is_demo(new.user_id) then
    return null;  -- don't add the row
  end if;
  return new;
end;
$$;

drop trigger if exists community_members_real_people_only on public.community_members;
create trigger community_members_real_people_only
  before insert on public.community_members
  for each row execute function public.skip_practice_trader_rows();

drop trigger if exists event_rsvps_real_people_only on public.event_rsvps;
create trigger event_rsvps_real_people_only
  before insert on public.event_rsvps
  for each row execute function public.skip_practice_trader_rows();

-- Remove the ones that are already there.
delete from public.community_members m
 using public.profiles p
 where p.id = m.user_id and p.is_demo;

delete from public.event_rsvps r
 using public.profiles p
 where p.id = r.user_id and p.is_demo;
