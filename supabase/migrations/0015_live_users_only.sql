-- =====================================================================
-- 0015_live_users_only.sql
-- Tradity is about LIVE users. There is exactly ONE fake thing left: the
-- practice trader Mochi with ONE item, so people can see what a listing
-- (and a trade) looks like. Mochi never starts anything:
--   * no welcome offer when you open your box (existing ones removed),
--   * no chat or direct-message replies, no reviews,
--   * no made-up trading history ("Experienced" keeps its badge and
--     stats, without fake swaps),
--   * no items in events (the live events start empty).
-- If a real person makes an offer on Mochi's item, Mochi accepts it if
-- it's balanced (or asks for a bit more), and confirms, quietly. What
-- Mochi receives becomes its one item, so there's always exactly one.
-- Run after 0014.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) No more chatter: Mochi doesn't reply in chats or direct messages.
-- ---------------------------------------------------------------------
drop trigger if exists trade_messages_demo_text on public.trade_messages;
drop trigger if exists direct_messages_demo_reply on public.direct_messages;

-- When a real person sends Mochi a proposal: accept a balanced one, ask
-- for a bit more on an uneven one, or turn it down with a short reason.
create or replace function public.demo_on_proposal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_offer public.offers;
  v_bot uuid;
  v_human uuid := new.sender_id;
  v_give numeric;
  v_get numeric;
  v_total numeric;
  v_extra uuid[] := '{}';
  v_item record;
  v_reason text;
begin
  if new.round_id is null or v_human is null then return new; end if;
  select * into v_offer from public.offers where id = new.offer_id;
  v_bot := case when v_human = v_offer.sender_id then v_offer.recipient_id else v_offer.sender_id end;
  if not public.is_demo(v_bot) or public.is_demo(v_human) or v_offer.status <> 'pending'
     or public.is_blocked_between(v_bot, v_human) then
    return new;
  end if;

  begin
    select coalesce(sum(public.listing_points(l.rarity, l.condition)) filter (where oi.giver_id = v_bot), 0),
           coalesce(sum(public.listing_points(l.rarity, l.condition)) filter (where oi.giver_id <> v_bot), 0)
      into v_give, v_get
    from public.offer_items oi join public.listings l on l.id = oi.listing_id
    where oi.round_id = new.round_id;

    if v_get >= v_give - greatest(0.5, 0.2 * greatest(v_give, v_get)) then
      perform public._accept_offer_as(new.offer_id, v_bot);
    else
      -- Ask for the person's cheapest other items until it's fair (up to 3).
      v_total := v_get;
      for v_item in
        select l.id, public.listing_points(l.rarity, l.condition) as pts
        from public.listings l
        where l.owner_id = v_human and l.status = 'available' and l.for_trade
          and l.id not in (select oi.listing_id from public.offer_items oi where oi.round_id = new.round_id)
        order by 2 asc
      loop
        exit when v_total >= v_give - greatest(0.5, 0.2 * greatest(v_give, v_total))
               or coalesce(array_length(v_extra, 1), 0) >= 3;
        v_extra := v_extra || v_item.id;
        v_total := v_total + v_item.pts;
      end loop;

      if v_total >= v_give - greatest(0.5, 0.2 * greatest(v_give, v_total))
         and coalesce(array_length(v_extra, 1), 0) > 0 then
        perform public.create_offer_round(
          new.offer_id, v_bot,
          (select array_agg(oi.listing_id) from public.offer_items oi where oi.round_id = new.round_id) || v_extra,
          format('Counter-offer: added %s more of your items to balance it (%s points each way). Accept if that works.',
                 array_length(v_extra, 1), v_give));
      else
        v_reason := format('Practice trader: too uneven (they''d give %s points and get %s).', v_give, v_get);
        update public.offers set status = 'declined', closed_reason = v_reason where id = new.offer_id;
        insert into public.trade_messages (offer_id, kind, body) values (new.offer_id, 'system', v_reason);
      end if;
    end if;
  exception when others then
    raise warning 'Practice trader could not respond: %', sqlerrm;
  end;
  return new;
end;
$$;

-- A swap with Mochi: Mochi confirms its side (no message).
create or replace function public.demo_on_trade_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status <> 'planning' or (public.is_demo(new.sender_id) and public.is_demo(new.recipient_id)) then
    return new;
  end if;
  begin
    if public.is_demo(new.sender_id) then perform public._confirm_swap_as(new.id, new.sender_id); end if;
    if public.is_demo(new.recipient_id) then perform public._confirm_swap_as(new.id, new.recipient_id); end if;
  exception when others then
    raise warning 'Practice trader could not confirm: %', sqlerrm;
  end;
  return new;
end;
$$;


-- ---------------------------------------------------------------------
-- 2) Exactly ONE item for the practice trader.
-- ---------------------------------------------------------------------

-- During a session: keep one item visible (up for trade); anything else
-- they own is hidden (kept, so people's trade history still shows it).
create or replace function public._tidy_practice_items(p_bot uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_keep uuid;
begin
  select l.id into v_keep from public.listings l
  where l.owner_id = p_bot and l.status = 'available' and l.for_trade and not l.is_private
  order by l.created_at desc
  limit 1;
  if v_keep is null then
    select l.id into v_keep from public.listings l
    where l.owner_id = p_bot and l.status = 'available'
    order by l.created_at desc
    limit 1;
    if v_keep is not null then
      update public.listings set for_trade = true, is_private = false where id = v_keep;
    end if;
  end if;
  update public.listings set is_private = true
   where owner_id = p_bot and id is distinct from v_keep and not is_private;
end;
$$;
revoke execute on function public._tidy_practice_items(uuid) from public, anon, authenticated;

-- A finished swap with Mochi: no review; what Mochi got becomes its one item.
create or replace function public.demo_on_trade_completed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bot uuid;
begin
  foreach v_bot in array array[new.sender_id, new.recipient_id] loop
    if public.is_demo(v_bot) and not (public.is_demo(new.sender_id) and public.is_demo(new.recipient_id)) then
      begin
        update public.listings
           set for_trade = true,
               looking_for = (select ci.series from public.catalog_items ci order by random() limit 1)
         where owner_id = v_bot
           and id in (select oi.listing_id from public.offer_items oi where oi.round_id = new.round_id);
        perform public._tidy_practice_items(v_bot);
      exception when others then
        raise warning 'Practice trader could not finish up: %', sqlerrm;
      end;
    end if;
  end loop;
  return new;
end;
$$;

-- Clean slate: delete everything the practice trader(s) own except ONE
-- item up for trade (making one if needed). Used below and by
-- reset-prototype.sql. The caller switches notifications off.
create or replace function public._reset_practice_items()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bb uuid := (select id from public.communities where slug = 'blind-boxes');
  v_bot uuid;
  v_keep uuid;
begin
  for v_bot in select id from public.profiles where is_demo loop
    v_keep := null;
    select l.id into v_keep from public.listings l
    where l.owner_id = v_bot and l.status = 'available' and l.for_trade and not l.is_private
    order by (l.rarity = 'uncommon') desc, l.created_at
    limit 1;

    -- Offers (and their trades) that include any of their other items...
    delete from public.offers o
     where exists (
       select 1
       from public.offer_rounds r
       join public.offer_items oi on oi.round_id = r.id
       join public.listings l on l.id = oi.listing_id
       where r.offer_id = o.id and l.owner_id = v_bot and l.id is distinct from v_keep
     );
    -- ...then the items themselves.
    delete from public.listings where owner_id = v_bot and id is distinct from v_keep;

    if v_keep is null and v_bb is not null then
      perform public._demo_listing(v_bot, v_bb, 'uncommon', true);
    end if;
  end loop;
end;
$$;
revoke execute on function public._reset_practice_items() from public, anon, authenticated;


-- ---------------------------------------------------------------------
-- 3) Opening your box: no welcome offer. "Experienced" is stats only.
-- ---------------------------------------------------------------------
create or replace function public._give_trading_history(p_user uuid, p_community uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trades int := 6 + floor(random() * 11)::int;  -- 6 to 16 trades before Tradity
begin
  update public.profiles
     set trader_level = 'experienced',
         trades_completed = trades_completed + v_trades,
         rating_count = v_trades - floor(random() * 3)::int,
         rating_avg = round((4.6 + random() * 0.4)::numeric, 1),
         bio = case when bio is null or bio = 'New to Tradity and ready to trade!'
                    then 'Experienced trader. Fair swaps and fast replies! ✨' else bio end
   where id = p_user;
end;
$$;
revoke execute on function public._give_trading_history(uuid, uuid) from public, anon, authenticated;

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

  -- Trader level: about 1 in 3 people start as an Experienced trader.
  if random() < 0.35 then
    perform public._give_trading_history(v_user, p_community_id);
  end if;

  return v_ids;
end;
$$;
revoke execute on function public.claim_starter_pack(uuid) from public, anon;
grant execute on function public.claim_starter_pack(uuid) to authenticated;


-- ---------------------------------------------------------------------
-- 4) Seeding: Mochi with ONE item. Practice events start EMPTY.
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
begin
  if v_bb is null or not exists (select 1 from public.catalog_items) then return; end if;

  insert into public.profiles
    (id, username, display_name, avatar_path, bio, location, trades_completed, rating_count, rating_avg,
     is_demo, trader_level, starter_pack_claimed_at)
  values
    (v_mochi, 'mochi_trades', 'Mochi', '/avatars/1.svg',
     'Practice trader: an example of what a trader looks like. Real people are the ones to trade with!',
     'UC San Diego', 34, 31, 4.90, true, 'experienced', now())
  on conflict (id) do nothing;

  if not exists (select 1 from public.listings l where l.owner_id = v_mochi) then
    perform public._demo_listing(v_mochi, v_bb, 'uncommon', true);
  end if;
end;
$$;
revoke execute on function public.seed_demo_history() from public, anon, authenticated;

-- The live events (Swap Meet, Showcase Contest, Mystery Swap), with
-- nothing fake in them: real people bring the items.
create or replace function public.add_demo_activity(p_community_id uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_created int := 0;
begin
  if auth.uid() is not null and not public.is_member(p_community_id) then
    raise exception 'Join the community first.' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.events e
    where e.community_id = p_community_id and e.type = 'swap_meet' and e.status = 'live' and e.created_by is null
  ) then
    insert into public.events (community_id, type, title, description, starts_at, status)
    values (p_community_id, 'swap_meet', 'Live Swap Meet',
            'Happening right now! Bring an item, get your trade quest, and go meet people in the room.',
            now(), 'live');
    v_created := v_created + 1;
  end if;

  if not exists (
    select 1 from public.events e
    where e.community_id = p_community_id and e.type = 'showcase_contest' and e.status = 'live' and e.created_by is null
  ) then
    insert into public.events (community_id, type, title, description, theme, starts_at, status)
    values (p_community_id, 'showcase_contest', 'Live Showcase Contest',
            'Voting is open now! Enter one of your items, then vote for your favourite.',
            'Best trinket', now(), 'live');
    v_created := v_created + 1;
  end if;

  if not exists (
    select 1 from public.events e
    where e.community_id = p_community_id and e.type = 'mystery_swap' and e.status <> 'ended' and e.created_by is null
      and e.title = 'Mystery Swap'
  ) then
    insert into public.events (community_id, type, title, description, starts_at, status)
    values (p_community_id, 'mystery_swap', 'Mystery Swap',
            'Put one item in the pool. When the HOST shuffles, everyone gets a surprise from someone else!',
            now() + interval '30 minutes', 'upcoming');
    v_created := v_created + 1;
  end if;

  return v_created;
end;
$$;
revoke execute on function public.add_demo_activity(uuid) from public, anon;
grant execute on function public.add_demo_activity(uuid) to authenticated;


-- ---------------------------------------------------------------------
-- 5) Clean up what's already there (no notifications while doing it).
-- ---------------------------------------------------------------------
select set_config('popswap.quiet', 'on', true);

-- Welcome offers and anything else Mochi started that's still open.
delete from public.offers o where o.status = 'pending' and public.is_demo(o.sender_id);
-- Mochi's items in events.
delete from public.event_entries e using public.profiles p where p.id = e.user_id and p.is_demo;
-- Down to one item.
select public._reset_practice_items();

select set_config('popswap.quiet', 'off', true);
