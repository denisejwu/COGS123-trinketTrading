-- =====================================================================
-- 0013_one_practice_trader.sql
-- Just ONE practice trader: Mochi. The other nine are removed, so the
-- people you see around Tradity are real classmates (plus Mochi, for
-- trying things on your own).
--   * Welcome offers, the live practice events and the "Experienced"
--     history all use Mochi now.
--   * Each welcome offer uses a Mochi item nobody else has been offered
--     (Mochi gets a new one if needed), so 50 people opening boxes at once
--     don't all get offers on the same few items.
-- The practice traders are generated data, so the others can be brought
-- back later by re-running their seed if ever needed.
-- Run after 0012.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Remove the other nine (offers first, then items, then the people;
--    no notifications while doing it). Same safe order as
--    supabase/reset-prototype.sql.
-- ---------------------------------------------------------------------
select set_config('popswap.quiet', 'on', true);

delete from public.offers o
 where o.sender_id in (select id from public.profiles where is_demo and id <> 'd0000000-0000-4000-8000-000000000001')
    or o.recipient_id in (select id from public.profiles where is_demo and id <> 'd0000000-0000-4000-8000-000000000001');
delete from public.listings where owner_id in (select id from public.profiles where is_demo and id <> 'd0000000-0000-4000-8000-000000000001');
delete from public.profiles where id in (select id from public.profiles where is_demo and id <> 'd0000000-0000-4000-8000-000000000001');

select set_config('popswap.quiet', 'off', true);


-- ---------------------------------------------------------------------
-- 2) Seeding: just Mochi, with plenty of items to trade.
-- ---------------------------------------------------------------------
create or replace function public.seed_demo_history()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bb uuid := (select id from public.communities where slug = 'blind-boxes');
  v_mochi uuid := 'd0000000-0000-4000-8000-000000000001';
  v_r public.listing_rarity;
begin
  if v_bb is null or not exists (select 1 from public.catalog_items) then return; end if;

  insert into public.profiles
    (id, username, display_name, avatar_path, bio, location, trades_completed, rating_count, rating_avg,
     is_demo, trader_level, starter_pack_claimed_at)
  values
    (v_mochi, 'mochi_trades', 'Mochi', '/avatars/1.svg',
     'Practice trader. I answer instantly, so try a trade with me!', 'UC San Diego', 34, 31, 4.90,
     true, 'experienced', now())
  on conflict (id) do nothing;

  insert into public.community_members (community_id, user_id) values (v_bb, v_mochi) on conflict do nothing;

  -- Items to trade (first run only): a spread of rarities, plus a couple to show off.
  if not exists (select 1 from public.listings l where l.owner_id = v_mochi) then
    foreach v_r in array array['common', 'common', 'common', 'common', 'uncommon', 'uncommon', 'uncommon',
                               'rare', 'rare', 'secret']::public.listing_rarity[] loop
      perform public._demo_listing(v_mochi, v_bb, v_r, true);
    end loop;
    perform public._demo_listing(v_mochi, v_bb, 'rare', false);
    perform public._demo_listing(v_mochi, v_bb, 'uncommon', false);
  end if;
end;
$$;
revoke execute on function public.seed_demo_history() from public, anon, authenticated;


-- ---------------------------------------------------------------------
-- 3) Practice activity in a room: works with any number of practice
--    traders (now one). A live Swap Meet, a live Showcase Contest and a
--    Mystery Swap starting soon. Safe to call again.
-- ---------------------------------------------------------------------
create or replace function public.add_demo_activity(p_community_id uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bots uuid[];
  v_bot uuid;
  v_event uuid;
  v_listing uuid;
  v_created int := 0;
begin
  if auth.uid() is not null and not public.is_member(p_community_id) then
    raise exception 'Join the community first.' using errcode = '42501';
  end if;
  v_bots := array(select id from public.profiles where is_demo order by random());
  if coalesce(array_length(v_bots, 1), 0) = 0 then
    raise exception 'The practice trader isn''t set up yet (run seed.sql).' using errcode = 'P0002';
  end if;

  insert into public.community_members (community_id, user_id)
  select p_community_id, b from unnest(v_bots) b on conflict do nothing;

  -- At least 3 items to trade in this room per practice trader.
  foreach v_bot in array v_bots loop
    while (select count(*) from public.listings l
           where l.owner_id = v_bot and l.community_id = p_community_id and l.status = 'available' and l.for_trade) < 3 loop
      perform public._demo_listing(v_bot, p_community_id,
        (array['common', 'uncommon', 'rare'])[1 + floor(random() * 3)::int]::public.listing_rarity, true);
    end loop;
  end loop;

  -- Live Swap Meet with a few practice items on the table.
  if not exists (
    select 1 from public.events e
    where e.community_id = p_community_id and e.type = 'swap_meet' and e.status = 'live' and e.created_by is null
  ) then
    insert into public.events (community_id, type, title, description, starts_at, status)
    values (p_community_id, 'swap_meet', 'Live Swap Meet',
            'Happening right now! Bring an item, get your trade quest, and go meet people in the room.',
            now(), 'live')
    returning id into v_event;
    insert into public.event_entries (event_id, user_id, listing_id)
    select v_event, l.owner_id, l.id
    from public.listings l join public.profiles p on p.id = l.owner_id
    where p.is_demo and l.community_id = p_community_id and l.status = 'available' and l.for_trade
    order by random()
    limit 3;
    insert into public.event_rsvps (event_id, user_id) select v_event, b from unnest(v_bots) b on conflict do nothing;
    v_created := v_created + 1;
  end if;

  -- Live Showcase Contest with one entry per practice trader.
  if not exists (
    select 1 from public.events e
    where e.community_id = p_community_id and e.type = 'showcase_contest' and e.status = 'live' and e.created_by is null
  ) then
    insert into public.events (community_id, type, title, description, theme, starts_at, status)
    values (p_community_id, 'showcase_contest', 'Live Showcase Contest',
            'Voting is open now! Pick your favourite, or enter one of your own items.',
            'Best trinket', now(), 'live')
    returning id into v_event;
    foreach v_bot in array v_bots loop
      v_listing := public._demo_listing(v_bot, p_community_id, 'rare', false);
      insert into public.event_entries (event_id, user_id, listing_id, caption)
      values (v_event, v_bot, v_listing, 'My pride and joy ✨');
    end loop;
    v_created := v_created + 1;
  end if;

  -- Mystery Swap starting soon, with one practice item already in the pool.
  if not exists (
    select 1 from public.events e
    where e.community_id = p_community_id and e.type = 'mystery_swap' and e.status <> 'ended' and e.created_by is null
      and e.title = 'Mystery Swap'
  ) then
    insert into public.events (community_id, type, title, description, starts_at, status)
    values (p_community_id, 'mystery_swap', 'Mystery Swap',
            'Put one item in the pool. When the HOST shuffles, everyone gets a surprise from someone else!',
            now() + interval '30 minutes', 'upcoming')
    returning id into v_event;
    select l.id into v_listing from public.listings l
    where l.owner_id = v_bots[1] and l.status = 'available' and l.for_trade order by random() limit 1;
    if v_listing is not null then
      insert into public.event_entries (event_id, user_id, listing_id, caption)
      values (v_event, v_bots[1], v_listing, 'Enjoy your surprise! 🎁');
      update public.listings set status = 'pending' where id = v_listing;
    end if;
    v_created := v_created + 1;
  end if;

  return v_created;
end;
$$;
revoke execute on function public.add_demo_activity(uuid) from public, anon;
grant execute on function public.add_demo_activity(uuid) to authenticated;


-- ---------------------------------------------------------------------
-- 4) "Experienced" history: two past swaps with the practice trader(s).
-- ---------------------------------------------------------------------
create or replace function public._give_trading_history(p_user uuid, p_community uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bots uuid[] := array(select id from public.profiles where is_demo order by random() limit 2);
  v_count int;
  v_bot uuid;
  v_earlier int := 4 + floor(random() * 11)::int;  -- 4 to 14 trades before these two
  v_mine uuid;
  v_given uuid[] := '{}';
begin
  v_count := coalesce(array_length(v_bots, 1), 0);
  if v_count = 0 then return; end if;

  perform set_config('popswap.quiet', 'on', true);  -- no notifications for the past
  for i in 1 .. 2 loop
    v_bot := v_bots[least(i, v_count)];  -- with one practice trader, both swaps are with them
    v_mine := public._demo_listing(p_user, p_community, (array['common', 'uncommon'])[i]::public.listing_rarity, true);
    perform public._record_past_swap(
      v_bot, public._demo_listing(v_bot, p_community, (array['uncommon', 'common'])[i]::public.listing_rarity, true),
      p_user, v_mine,
      now() - ((i * 3 + floor(random() * 3)::int) * interval '1 day'), false);
    v_given := v_given || v_mine;
  end loop;
  perform set_config('popswap.quiet', 'off', true);

  -- The practice trader puts what they got from you back up for trade.
  update public.listings
     set for_trade = true, looking_for = (select ci.series from public.catalog_items ci order by random() limit 1)
   where id = any (v_given);

  update public.profiles
     set trader_level = 'experienced',
         trades_completed = trades_completed + 2 + v_earlier,
         rating_count = 2 + v_earlier - floor(random() * 3)::int,
         rating_avg = round((4.6 + random() * 0.4)::numeric, 1),
         bio = case when bio is null or bio = 'New to Tradity and ready to trade!'
                    then 'Experienced trader. Fair swaps and fast replies! ✨' else bio end
   where id = p_user;
end;
$$;
revoke execute on function public._give_trading_history(uuid, uuid) from public, anon, authenticated;


-- ---------------------------------------------------------------------
-- 5) Opening your box: the welcome offer uses a practice item that isn't
--    already in someone else's open offer (or a brand-new one).
-- ---------------------------------------------------------------------
create or replace function public.claim_starter_pack(p_community_id uuid)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_goal text;
  v_roll float;
  v_rarity public.listing_rarity;
  v_condition public.listing_condition;
  v_item public.catalog_items;
  v_listing_id uuid;
  v_ids uuid[] := '{}';
  v_mine public.listings;
  v_bot_item public.listings;
  v_pick uuid;
  v_name text;
begin
  if v_user is null then
    raise exception 'You need to be logged in.' using errcode = '28000';
  end if;
  if (select starter_pack_claimed_at from public.profiles where id = v_user) is not null then
    raise exception 'You already opened your starter pack.' using errcode = '23505';
  end if;
  if not exists (select 1 from public.communities c where c.id = p_community_id) then
    raise exception 'Community not found.' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.catalog_items) then
    raise exception 'Starter packs aren''t set up yet (run seed.sql).' using errcode = 'P0002';
  end if;

  insert into public.community_members (community_id, user_id)
  values (p_community_id, v_user)
  on conflict do nothing;

  select ci.series into v_goal from public.catalog_items ci order by random() limit 1;

  for i in 1 .. 4 loop
    v_roll := random() * 100;
    v_rarity := case when v_roll < 3 then 'secret' when v_roll < 15 then 'rare'
                     when v_roll < 40 then 'uncommon' else 'common' end;
    v_roll := random() * 100;
    v_condition := case when v_roll < 50 then 'sealed' when v_roll < 80 then 'like_new' else 'gently_used' end;

    select * into v_item from public.catalog_items ci where ci.rarity = v_rarity order by random() limit 1;

    insert into public.listings
      (owner_id, community_id, title, description, condition, rarity, for_trade, looking_for, catalog_item_id)
    values (
      v_user, p_community_id,
      v_item.name || ' · ' || v_item.series,
      v_item.blurb || ' (' || v_item.form || ', virtual trinket from a starter pack.)',
      v_condition, v_item.rarity, true, v_goal, v_item.id
    )
    returning id into v_listing_id;

    insert into public.listing_images (listing_id, path, position) values (v_listing_id, v_item.image_path, 0);
    v_ids := v_ids || v_listing_id;
  end loop;

  update public.profiles set starter_pack_claimed_at = now() where id = v_user;

  -- Your trader level: about 1 in 3 people start as an Experienced trader
  -- with a short trading history. Everyone else starts as a New trader.
  if random() < 0.35 then
    begin
      perform public._give_trading_history(v_user, p_community_id);
    exception when others then
      raise warning 'Trading history skipped: %', sqlerrm;
    end;
  end if;

  -- Welcome offer from the practice trader: an item worth about the same
  -- as one of yours (from your collecting goal if possible) that nobody
  -- else has an open offer for. If there's none, they get a new one.
  begin
    -- Roll the dice ONCE (inside a WHERE it would be re-rolled per row).
    v_pick := v_ids[1 + floor(random() * 4)::int];
    select * into v_mine from public.listings where id = v_pick;
    select l.* into v_bot_item
    from public.listings l join public.profiles p on p.id = l.owner_id
    where p.is_demo and l.status = 'available' and l.for_trade and not l.is_private
      and not exists (
        select 1
        from public.offers o join public.offer_items oi on oi.round_id = o.current_round_id
        where o.status = 'pending' and oi.listing_id = l.id
      )
    order by (l.title like '% · ' || v_goal) desc,
             abs(public.listing_points(l.rarity, l.condition) - public.listing_points(v_mine.rarity, v_mine.condition)),
             random()
    limit 1;
    if not found then
      v_listing_id := public._demo_listing(
        (select id from public.profiles where is_demo order by random() limit 1), p_community_id, v_mine.rarity, true);
      select * into v_bot_item from public.listings where id = v_listing_id;
    end if;
    if v_bot_item.id is not null then
      select display_name into v_name from public.profiles where id = v_user;
      perform public._start_offer_as(
        v_mine.id, array[v_bot_item.id],
        format('Hi %s, welcome to Tradity! 🎉 I love your %s. Would you trade it for my %s? Tap Accept to try your first swap!',
               v_name, split_part(v_mine.title, ' · ', 1), split_part(v_bot_item.title, ' · ', 1)),
        v_bot_item.owner_id);
    end if;
  exception when others then
    raise warning 'Welcome offer skipped: %', sqlerrm;
  end;

  return v_ids;
end;
$$;
revoke execute on function public.claim_starter_pack(uuid) from public, anon;
grant execute on function public.claim_starter_pack(uuid) to authenticated;
