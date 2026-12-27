-- Zugzwang: accounts, progress, friends and live battles.
-- Paste all of this into Supabase > SQL Editor, then press Run. It is safe to run again.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  code text not null unique,
  card jsonb not null default '{}' check (jsonb_typeof(card) = 'object' and pg_column_size(card) < 8000),
  updated_at timestamptz not null default now()
);
create table if not exists public.saves (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 600000),
  updated_at timestamptz not null default now()
);
create table if not exists public.friends (
  a uuid not null references auth.users (id) on delete cascade,
  b uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (a, b), check (a <> b)
);
alter table public.profiles enable row level security;
alter table public.saves enable row level security;
alter table public.friends enable row level security;

-- Start from nothing, then allow only what the app needs.
revoke all on public.profiles, public.saves, public.friends from anon, authenticated;
grant select on public.profiles, public.friends to authenticated;
grant update (card, updated_at) on public.profiles to authenticated;
grant select, insert, update on public.saves to authenticated;

drop policy if exists "see friends" on public.friends;
create policy "see friends" on public.friends for select to authenticated using (a = (select auth.uid()));
drop policy if exists "see self and friends" on public.profiles;
create policy "see self and friends" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or exists (select 1 from public.friends f where f.a = (select auth.uid()) and f.b = profiles.id));
drop policy if exists "change own card" on public.profiles;
create policy "change own card" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
drop policy if exists "own progress" on public.saves;
create policy "own progress" on public.saves for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Your friend code. Made the first time you log in.
create or replace function public.my_code() returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); c text;
begin
  if me is null then raise exception 'Log in first'; end if;
  select code into c from public.profiles where id = me;
  while c is null loop
    begin
      insert into public.profiles (id, code) values (me, (select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '') from generate_series(1, 6)));
    exception when unique_violation then null; end;
    select code into c from public.profiles where id = me;
  end loop;
  return c;
end $$;

-- Adding someone's code makes you friends both ways.
create or replace function public.add_friend(p_code text) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); them uuid;
begin
  if me is null then raise exception 'Log in first'; end if;
  select id into them from public.profiles where code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  if them is null then raise exception 'Nobody has that code. Check it and try again.'; end if;
  if them = me then raise exception 'That is your own code.'; end if;
  if (select count(*) from public.friends where a = me) >= 50 then raise exception 'You already have 50 friends here.'; end if;
  if (select count(*) from public.friends where a = them) >= 50 then raise exception 'They already have 50 friends here.'; end if;
  insert into public.friends (a, b) values (me, them), (them, me) on conflict do nothing;
end $$;
create or replace function public.remove_friend(p_id uuid) returns void language sql security definer set search_path = '' as $$
  delete from public.friends where (a = auth.uid() and b = p_id) or (b = auth.uid() and a = p_id);
$$;
create or replace function public.delete_me() returns void language sql security definer set search_path = '' as $$
  delete from auth.users where id = auth.uid();
$$;
-- A tiny question that keeps the database awake.
create or replace function public.ping() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles);
$$;
revoke all on function public.my_code(), public.add_friend(text), public.remove_friend(uuid), public.delete_me(), public.ping() from public, anon, authenticated;
grant execute on function public.my_code(), public.add_friend(text), public.remove_friend(uuid), public.delete_me() to authenticated;
grant execute on function public.ping() to anon, authenticated;

-- Live play: everyone has their own channel. Only you can speak on yours, and only your friends can listen.
drop policy if exists "zugzwang listen" on realtime.messages;
create policy "zugzwang listen" on realtime.messages for select to authenticated using (
  (select realtime.topic()) = 'live:' || (select auth.uid())::text
  or exists (select 1 from public.friends f where f.a = (select auth.uid()) and 'live:' || f.b::text = (select realtime.topic())));
drop policy if exists "zugzwang speak" on realtime.messages;
create policy "zugzwang speak" on realtime.messages for insert to authenticated with check ((select realtime.topic()) = 'live:' || (select auth.uid())::text);
