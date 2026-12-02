-- =====================================================================
-- reset-prototype.sql: a CLEAN SLATE before a prototype session.
--
-- Paste into Supabase -> SQL Editor and Run, right before class.
-- It permanently deletes EVERY real person's account and everything they
-- made: listings, offers, trades, chats, reviews, events and communities
-- they created, notifications, reports. Everyone (including HOST) just
-- signs in again with a name.
--
-- It KEEPS: the 6 starter communities, the virtual trinket catalog, Mochi
-- (the one practice trader, with ONE example item), and the starter
-- events (reset to their starting state, with fresh, empty live events).
--
-- Safe to run as often as you like. Nothing here can be undone.
-- =====================================================================
begin;

-- Needs the latest database update first (0013: one practice trader;
-- 0014: members are real people only; 0015: live users only;
-- 0016: the practice example in the live events).
-- If it's missing, stop here and change nothing.
do $$
begin
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'add_demo_activity' and p.prosrc like '%< 6 then%'
  ) or not exists (
    select 1 from pg_trigger where tgname = 'community_members_real_people_only'
  ) or exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'claim_starter_pack' and p.prosrc like '%_start_offer_as%'
  ) or not exists (
    select 1 from pg_proc where proname = '_place_practice_examples'
  ) then
    raise exception 'Your database is missing a recent update. Run the latest supabase/update.sql (it includes every recent update and is safe to run again), then run this file again. Nothing was changed.';
  end if;
end;
$$;

-- No notifications while we clear things out (see notify() in 0009).
select set_config('popswap.quiet', 'on', true);

-- Keep just ONE practice trader (Mochi): offers, then items, then the people.
delete from public.offers o
 where o.sender_id in (select id from public.profiles where is_demo and id <> 'd0000000-0000-4000-8000-000000000001')
    or o.recipient_id in (select id from public.profiles where is_demo and id <> 'd0000000-0000-4000-8000-000000000001');
delete from public.listings
 where owner_id in (select id from public.profiles where is_demo and id <> 'd0000000-0000-4000-8000-000000000001');
delete from public.profiles where is_demo and id <> 'd0000000-0000-4000-8000-000000000001';

-- Members and "going" lists are real people only (see 0014).
delete from public.community_members m using public.profiles p where p.id = m.user_id and p.is_demo;
delete from public.event_rsvps r using public.profiles p where p.id = r.user_id and p.is_demo;

-- 0) Every offer (and its trade, chat and reviews) that involves a real
--    person. Removing these FIRST matters: deleting someone's items
--    automatically closes open offers on them, and if the person who
--    made the offer was already deleted, that would fail.
delete from public.offers o
 where not public.is_demo(o.sender_id) or not public.is_demo(o.recipient_id);

-- ...then real people's items (one step at a time, so the order the
-- database would otherwise pick can't trip anything up).
delete from public.listings l
 using public.profiles p
 where l.owner_id = p.id and not p.is_demo;

-- 1) Events and communities that real people created.
delete from public.events e
 using public.profiles p
 where e.created_by = p.id and not p.is_demo;

delete from public.communities c
 using public.profiles p
 where c.created_by = p.id and not p.is_demo;

-- 2) Real people's logins. Deleting a login deletes the profile, and the
--    profile takes their listings, offers, trades, chats, reviews,
--    notifications... with it.
delete from auth.users u
 where not exists (select 1 from public.profiles p where p.id = u.id and p.is_demo);

-- Any leftover profile that isn't a practice trader.
delete from public.profiles where not is_demo;

-- 3) Practice traders' items: nothing should be stuck "in a trade".
update public.listings l
   set status = 'available', is_private = false
  from public.profiles p
 where p.id = l.owner_id and p.is_demo and (l.status <> 'available' or l.is_private);

-- 4) Fresh live events: remove the practice ones (they get re-made below)...
delete from public.events
 where created_by is null
   and title in ('Live Swap Meet', 'Live Showcase Contest', 'Mystery Swap');

-- ...put the starter events back to "upcoming" with no host...
update public.events
   set status = 'upcoming', host_id = null, revealed_at = null,
       starts_at = case when title = 'Meet & Trade Party' then now() + interval '1 hour' else starts_at end
 where created_by is null;

-- ...and the practice trader keeps exactly ONE item (see 0015).
select public._reset_practice_items();

-- Live Swap Meet, live Showcase Contest and a Mystery Swap in Blind Boxes.
-- Real people bring the items; the practice trader's one item sits in the
-- Swap Meet and the Showcase Contest as an example (see 0016).
select public.add_demo_activity((select id from public.communities where slug = 'blind-boxes'));

commit;

-- What's left (should be 0 real people, 1 practice trader, 1 practice item):
select count(*) filter (where not is_demo) as real_people,
       count(*) filter (where is_demo) as practice_traders,
       (select count(*) from public.listings l join public.profiles p on p.id = l.owner_id where p.is_demo) as practice_items
from public.profiles;
