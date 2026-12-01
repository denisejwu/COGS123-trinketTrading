-- =====================================================================
-- 0016_practice_example_in_events.sql
-- The practice trader's ONE item also shows in the two live practice
-- events, as an EXAMPLE that always stays the practice trader's:
--   * on the Live Swap Meet table (the app shows no "Make an offer" on it),
--   * as an entry in the Live Showcase Contest (the app never lets it win).
-- If someone trades for the item through its listing, the events switch
-- to the practice trader's new item, so the example is always theirs.
-- Run after 0015.
-- =====================================================================

-- Put the practice trader's current item in a room's live practice events
-- (once per event).
create or replace function public._place_practice_examples(p_community_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bot uuid;
  v_item uuid;
  v_event uuid;
begin
  for v_bot in select id from public.profiles where is_demo loop
    v_item := null;
    select l.id into v_item from public.listings l
    where l.owner_id = v_bot and not l.is_private
    order by l.created_at desc
    limit 1;
    continue when v_item is null;

    for v_event in
      select e.id from public.events e
      where e.community_id = p_community_id and e.created_by is null and e.status <> 'ended'
        and e.title in ('Live Swap Meet', 'Live Showcase Contest')
    loop
      if not exists (select 1 from public.event_entries x where x.event_id = v_event and x.user_id = v_bot) then
        insert into public.event_entries (event_id, user_id, listing_id, caption)
        values (v_event, v_bot, v_item, 'Example item from the practice trader');
      end if;
    end loop;
  end loop;
end;
$$;
revoke execute on function public._place_practice_examples(uuid) from public, anon, authenticated;

-- Same as 0015, plus: the practice trader's event entries follow its one
-- visible item.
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
  -- The example in the events is always the practice trader's current item.
  if v_keep is not null then
    update public.event_entries set listing_id = v_keep
     where user_id = p_bot and listing_id is distinct from v_keep;
  end if;
end;
$$;
revoke execute on function public._tidy_practice_items(uuid) from public, anon, authenticated;

-- Same as 0015 (three live events, nothing fake from people), plus the
-- one practice example in the Swap Meet and the Showcase Contest.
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

  perform public._place_practice_examples(p_community_id);
  return v_created;
end;
$$;
revoke execute on function public.add_demo_activity(uuid) from public, anon;
grant execute on function public.add_demo_activity(uuid) to authenticated;

-- Add the example to the live events that already exist.
select public._place_practice_examples(c.id) from public.communities c;
