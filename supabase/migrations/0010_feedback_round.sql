-- =====================================================================
-- 0010_feedback_round.sql
-- Changes from the first round of prototype feedback:
--   * The app is now called TRADITY (PopSwap was taken).
--   * Events have a real HOST. Only the host sees the host controls.
--     Starter events have no host until someone claims them from the
--     room's QR screen.
--   * TRADE QUESTS for in-person trading: at a live Swap Meet everyone
--     gets "Your goal: trade for THIS item", owned by a real person in
--     the room. Go find them, say hi, and trade face to face.
--   * Trade matches show real people and people near you first, one card
--     per item.
--   * "What others traded for items like this", shown while you decide
--     on an offer.
-- Run after 0009.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1) PopSwap -> Tradity
-- Rewrites every database function whose text says "PopSwap" (welcome
-- messages, the default bio...) and the data that already says it.
-- ---------------------------------------------------------------------
do $$
declare
  f record;
begin
  for f in
    select p.oid
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f' and p.prosrc like '%PopSwap%'
  loop
    execute replace(pg_get_functiondef(f.oid), 'PopSwap', 'Tradity');
  end loop;
end;
$$;

update public.profiles set bio = replace(bio, 'PopSwap', 'Tradity') where bio like '%PopSwap%';
update public.communities set description = replace(description, 'PopSwap', 'Tradity') where description like '%PopSwap%';
alter table public.events alter column place set default 'In the Tradity room';
update public.events
   set place = replace(place, 'PopSwap', 'Tradity'),
       description = replace(description, 'PopSwap', 'Tradity')
 where place like '%PopSwap%' or description like '%PopSwap%';
update public.trade_messages set body = replace(body, 'PopSwap', 'Tradity') where body like '%PopSwap%';
update public.direct_messages set body = replace(body, 'PopSwap', 'Tradity') where body like '%PopSwap%';
update public.reviews set comment = replace(comment, 'PopSwap', 'Tradity') where comment like '%PopSwap%';


-- ---------------------------------------------------------------------
-- 2) Event hosts
-- host_id = who runs the event. If it's empty, the creator hosts.
-- Starter events (no creator) wait for someone to claim them.
-- ---------------------------------------------------------------------
alter table public.events add column host_id uuid references public.profiles (id) on delete set null;

create or replace function public.can_host_event(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.events e
    where e.id = p_event_id and coalesce(e.host_id, e.created_by) = auth.uid()
  );
$$;

-- claim_event_host: become the host of an event that has no host yet
-- (used on the room's QR screen, which the session runner has open).
create or replace function public.claim_event_host(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event public.events;
begin
  select * into v_event from public.events where id = p_event_id for update;
  if not found or auth.uid() is null or not public.is_member(v_event.community_id) then
    raise exception 'Join the community first.' using errcode = '42501';
  end if;
  if coalesce(v_event.host_id, v_event.created_by) = auth.uid() then
    return;  -- already yours
  end if;
  if coalesce(v_event.host_id, v_event.created_by) is not null then
    raise exception 'This event already has a host.' using errcode = '23505';
  end if;
  update public.events set host_id = auth.uid() where id = p_event_id;
end;
$$;
revoke execute on function public.claim_event_host(uuid) from public, anon;
grant execute on function public.claim_event_host(uuid) to authenticated;


-- ---------------------------------------------------------------------
-- 3) Trade quests (in-person trading at a live Swap Meet)
-- ---------------------------------------------------------------------
create table public.event_quests (
  event_id        uuid not null references public.events (id) on delete cascade,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  listing_id      uuid not null references public.listings (id) on delete cascade,
  -- Who had the item when the quest was handed out (the person to find).
  target_owner_id uuid not null references public.profiles (id) on delete cascade,
  created_at      timestamptz not null default now(),
  primary key (event_id, user_id)
);
create index event_quests_owner_idx on public.event_quests (event_id, target_owner_id);

alter table public.event_quests enable row level security;

-- Everyone in the room can see the quests, so you can also see who's
-- coming to find YOU. Quests are only handed out by get_trade_quest().
create policy "Room members can see trade quests"
  on public.event_quests for select to authenticated
  using (exists (
    select 1 from public.events e where e.id = event_id and public.is_member(e.community_id)
  ));
revoke insert, update, delete on public.event_quests from anon, authenticated;
grant select on public.event_quests to authenticated;

-- get_trade_quest: your quest for this Swap Meet (made the first time
-- you ask). It's always an item from a REAL person in the room, never a
-- practice trader, because the point is to meet them. Preference goes to
-- people taking part in the event, then items from your collecting goal,
-- then people nobody else is hunting yet. Returns null if nobody else in
-- the room has an item to trade yet.
create or replace function public.get_trade_quest(p_event_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_event public.events;
  v_quest public.event_quests;
  v_goal text;
  v_pick uuid;
  v_owner uuid;
begin
  select * into v_event from public.events where id = p_event_id;
  if not found or v_user is null or not public.is_member(v_event.community_id) then
    raise exception 'Join the community first.' using errcode = '42501';
  end if;
  if v_event.type <> 'swap_meet' or v_event.status <> 'live' then
    raise exception 'Trade quests start when the swap meet is live.' using errcode = '22023';
  end if;

  -- Keep your quest while it can still happen (or once it's done).
  select * into v_quest from public.event_quests q where q.event_id = p_event_id and q.user_id = v_user;
  if found then
    if exists (
      select 1 from public.listings l
      where l.id = v_quest.listing_id
        and (l.owner_id = v_user
          or (l.owner_id = v_quest.target_owner_id and l.status in ('available', 'pending') and l.for_trade))
    ) then
      return v_quest.listing_id;
    end if;
    -- Someone else got it first: hand out a new quest.
    delete from public.event_quests where event_id = p_event_id and user_id = v_user;
  end if;

  -- Your collecting goal (the "Looking for" on your starter items).
  select l.looking_for into v_goal
  from public.listings l
  where l.owner_id = v_user and l.looking_for is not null
  order by l.created_at
  limit 1;

  select l.id, l.owner_id into v_pick, v_owner
  from public.listings l
  join public.profiles p on p.id = l.owner_id
  join public.community_members m on m.community_id = v_event.community_id and m.user_id = l.owner_id
  where l.owner_id <> v_user
    and not p.is_demo
    and l.status = 'available' and l.for_trade
    and not public.is_blocked_between(v_user, l.owner_id)
  order by
    (exists (select 1 from public.event_rsvps r where r.event_id = p_event_id and r.user_id = l.owner_id)
      or exists (select 1 from public.event_entries x where x.event_id = p_event_id and x.user_id = l.owner_id)
      or exists (select 1 from public.event_quests q where q.event_id = p_event_id and q.user_id = l.owner_id)) desc,
    (v_goal is not null and l.title ilike '%' || v_goal || '%') desc,
    (select count(*) from public.event_quests q where q.event_id = p_event_id and q.target_owner_id = l.owner_id),
    random()
  limit 1;

  if v_pick is null then
    return null;
  end if;

  insert into public.event_quests (event_id, user_id, listing_id, target_owner_id)
  values (p_event_id, v_user, v_pick, v_owner);
  -- Getting a quest counts as going to the event.
  insert into public.event_rsvps (event_id, user_id) values (p_event_id, v_user) on conflict do nothing;
  return v_pick;
end;
$$;
revoke execute on function public.get_trade_quest(uuid) from public, anon;
grant execute on function public.get_trade_quest(uuid) to authenticated;

alter publication supabase_realtime add table public.event_quests;


-- ---------------------------------------------------------------------
-- 4) Trade matches: real people first, then people in your area (same
-- "School or city"), then perfect matches. One card per item.
-- ---------------------------------------------------------------------
create or replace function public.get_trade_matches(p_limit int default 12)
returns table (my_listing_id uuid, their_listing_id uuid, match_kind text)
language sql
stable
security invoker
set search_path = ''
as $$
  with me as (
    select coalesce(lower(trim(p.location)), '') as loc from public.profiles p where p.id = auth.uid()
  ),
  mine as (
    select l.id, l.title, l.looking_for from public.listings l
    where l.owner_id = auth.uid() and l.status = 'available' and l.for_trade
  ),
  theirs as (
    select l.id, l.title, l.looking_for, l.created_at, p.is_demo,
           ((select loc from me) <> '' and coalesce(lower(trim(p.location)), '') = (select loc from me)) as nearby
    from public.listings l join public.profiles p on p.id = l.owner_id
    where l.owner_id <> auth.uid() and l.status = 'available' and l.for_trade
      and not public.is_blocked_between(auth.uid(), l.owner_id)
  ),
  they_have as (
    select m.id as my_id, t.id as their_id
    from mine m join theirs t
      on m.looking_for is not null
     and to_tsvector('english', t.title) @@ websearch_to_tsquery('english', m.looking_for)
  ),
  you_have as (
    select m.id as my_id, t.id as their_id
    from mine m join theirs t
      on t.looking_for is not null
     and to_tsvector('english', m.title) @@ websearch_to_tsquery('english', t.looking_for)
  ),
  matches as (
    select coalesce(a.my_id, b.my_id) as my_id,
           coalesce(a.their_id, b.their_id) as their_id,
           case when a.my_id is not null and b.my_id is not null then 'perfect'
                when a.my_id is not null then 'they_have'
                else 'you_have' end as kind
    from they_have a
    full outer join you_have b on a.my_id = b.my_id and a.their_id = b.their_id
  ),
  one_per_item as (
    select distinct on (m.their_id) m.my_id, m.their_id, m.kind, t.is_demo, t.nearby, t.created_at
    from matches m join theirs t on t.id = m.their_id
    order by m.their_id, (m.kind = 'perfect') desc
  )
  select my_id, their_id, kind
  from one_per_item
  order by is_demo, nearby desc, (kind = 'perfect') desc, created_at desc
  limit greatest(1, least(coalesce(p_limit, 12), 50));
$$;


-- ---------------------------------------------------------------------
-- 5) Swaps like this one: finished trades that included the same item
-- (or, failing that, the same series), so you can see what people gave
-- for it while you decide on an offer.
-- ---------------------------------------------------------------------
create or replace function public.swaps_like(p_listing_id uuid, p_limit int default 4)
returns table (
  trade_id uuid,
  completed_at timestamptz,
  a_username text, a_name text, a_avatar text,
  a_item_id uuid, a_item_title text, a_item_image text, a_items int,
  b_username text, b_name text, b_avatar text,
  b_item_id uuid, b_item_title text, b_item_image text, b_items int,
  stars numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  with target as (
    select l.catalog_item_id, split_part(l.title, ' · ', 1) as name,
           nullif(split_part(l.title, ' · ', 2), '') as series
    from public.listings l where l.id = p_listing_id
  ),
  hits as (
    select t.id,
           max(case
                 when (l.catalog_item_id is not null and l.catalog_item_id = tg.catalog_item_id)
                      or split_part(l.title, ' · ', 1) = tg.name then 2
                 when tg.series is not null and split_part(l.title, ' · ', 2) = tg.series then 1
                 else 0
               end) as score
    from public.trades t
    join public.offer_items oi on oi.round_id = t.round_id
    join public.listings l on l.id = oi.listing_id
    cross join target tg
    where t.status = 'completed'
    group by t.id
  )
  select s.*
  from hits h
  join public.recent_swaps(null, 30) s on s.trade_id = h.id
  where h.score > 0
  order by h.score desc, s.completed_at desc
  limit least(greatest(coalesce(p_limit, 4), 1), 12);
$$;
revoke execute on function public.swaps_like(uuid, int) from public, anon;
grant execute on function public.swaps_like(uuid, int) to authenticated;
