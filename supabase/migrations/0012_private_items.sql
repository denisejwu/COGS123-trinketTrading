-- =====================================================================
-- 0012_private_items.sql
-- Feedback round 3:
--   * PRIVATE items. Something you get in a swap (or a mystery swap) is
--     no longer shown publicly straight away: it goes to your Private
--     shelf, which only you can see. From there you choose "Up for trade"
--     or "Showcase".
--   * The swap room is now part of the offer page, so messages say
--     "Confirm swap" instead of "head to the swap room".
-- Run after 0011.
-- =====================================================================

alter table public.listings add column is_private boolean not null default false;

-- Is this listing part of one of MY negotiations? (Then I can still see
-- it after it changes hands, e.g. in the finished deal.)
create or replace function public.listing_in_my_trade(p_listing_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.offer_items oi
    join public.offer_rounds r on r.id = oi.round_id
    join public.offers o on o.id = r.offer_id
    where oi.listing_id = p_listing_id and auth.uid() in (o.sender_id, o.recipient_id)
  );
$$;

-- Private items: only the owner (and people who traded for them) can see them.
drop policy "Logged-in users can view listings" on public.listings;
create policy "Logged-in users can view listings"
  on public.listings for select to authenticated
  using (not is_private or owner_id = (select auth.uid()) or public.listing_in_my_trade(id));

-- When an item changes owner, it lands on the new owner's Private shelf.
-- (Practice traders put theirs straight back up for trade instead.)
create or replace function public.listing_new_owner_private()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.owner_id is distinct from old.owner_id then
    if public.is_demo(new.owner_id) then
      new.is_private := false;
    else
      new.is_private := true;
      new.for_trade := false;
      new.looking_for := null;
    end if;
  end if;
  return new;
end;
$$;

create trigger listings_new_owner_private
  before update of owner_id on public.listings
  for each row execute function public.listing_new_owner_private();

-- set_listing_visibility: the owner moves an item between
-- 'trade' (up for trade), 'showcase' (shown off) and 'private' (only you).
create or replace function public.set_listing_visibility(p_listing_id uuid, p_mode text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_listing public.listings;
begin
  select * into v_listing from public.listings where id = p_listing_id for update;
  if not found or v_listing.owner_id <> auth.uid() then
    raise exception 'Only the owner can do that.' using errcode = '42501';
  end if;
  if p_mode not in ('trade', 'showcase', 'private') then
    raise exception 'Pick trade, showcase or private.' using errcode = '22023';
  end if;
  if v_listing.status <> 'available' then
    raise exception 'This item is part of a trade right now.' using errcode = '22023';
  end if;
  update public.listings
     set for_trade = (p_mode = 'trade'),
         is_private = (p_mode = 'private')
   where id = p_listing_id;
end;
$$;
revoke execute on function public.set_listing_visibility(uuid, text) from public, anon;
grant execute on function public.set_listing_visibility(uuid, text) to authenticated;

-- New wording now that the swap happens on the offer page.
do $$
declare
  f record;
  def text;
  pairs text[][] := array[
    array['accepted! Head to the swap room.', 'accepted! Tap Confirm swap to finish.'],
    array['Open the swap room and tap Confirm swap to finish.', 'Tap Confirm swap to finish.'],
    array['Your turn in the swap room', 'Your turn: tap Confirm swap'],
    array['Confirm in the swap room and the items will swap.', 'Tap Confirm swap and the items will swap.'],
    array['just tap Confirm swap above!', 'just tap Confirm swap!']
  ];
begin
  for f in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
      and (p.prosrc like '%swap room%' or p.prosrc like '%Confirm swap above%')
  loop
    def := pg_get_functiondef(f.oid);
    for i in 1 .. array_length(pairs, 1) loop
      def := replace(def, pairs[i][1], pairs[i][2]);
    end loop;
    execute def;
  end loop;
end;
$$;
