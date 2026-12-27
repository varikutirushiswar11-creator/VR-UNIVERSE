-- ==============================================================================
-- OUR LITTLE UNIVERSE â€” CRITICAL SECURITY & DATA ISOLATION MIGRATION
-- Migration Version: 20261227_critical_security_isolation
--
-- NON-DESTRUCTIVE:
--   - Creates full backup copies of existing tables (_backup_20261227_*)
--   - Preserves ALL existing photos, videos, albums, spaces, and users
--   - Quarantines rows with missing/ambiguous ownership instead of deleting
--   - Enforces auth.uid() ownership, non-recursive RLS, 3-state partnerships,
--     and private Supabase Storage with signed URL access
-- ==============================================================================

-- 0. Ensure pgcrypto / gen_random_uuid is available
create extension if not exists pgcrypto;

-- 1. Non-destructive backups of all existing tables before any changes
create table if not exists public._backup_20261227_users as table public.users;
create table if not exists public._backup_20261227_spaces as table public.spaces;
create table if not exists public._backup_20261227_space_members as table public.space_members;
create table if not exists public._backup_20261227_albums as table public.albums;
create table if not exists public._backup_20261227_memories as table public.memories;

-- Lock down backup tables immediately so no client can ever read them
revoke all on public._backup_20261227_users from anon, authenticated, public;
revoke all on public._backup_20261227_spaces from anon, authenticated, public;
revoke all on public._backup_20261227_space_members from anon, authenticated, public;
revoke all on public._backup_20261227_albums from anon, authenticated, public;
revoke all on public._backup_20261227_memories from anon, authenticated, public;

-- Lock down legacy public.users table (contains legacy plaintext passwords)
revoke all on public.users from anon, authenticated, public;

-- 2. Create public.profiles (strictly tied to auth.users.id)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  legacy_user_id text,
  phone text,
  email text,
  display_name text not null default 'Love',
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Add auth.uid() ownership & quarantine columns to existing core tables
alter table public.spaces add column if not exists owner_auth_id uuid references auth.users(id) on delete set null;
alter table public.spaces add column if not exists quarantined boolean not null default false;
alter table public.spaces add column if not exists relationship_start_date date;
alter table public.spaces add column if not exists anniversary_date date;

alter table public.space_members add column if not exists auth_user_id uuid references auth.users(id) on delete cascade;

alter table public.albums add column if not exists user_id uuid references auth.users(id) on delete set null;

alter table public.memories add column if not exists user_id uuid references auth.users(id) on delete set null;
alter table public.memories add column if not exists quarantined boolean not null default false;
alter table public.memories add column if not exists is_favorite boolean not null default false;
alter table public.memories add column if not exists caption text;

-- 4. Create strict 3-state Partner Authorization table
create table if not exists public.partnerships (
  partnership_id uuid primary key default gen_random_uuid(),
  space_id text not null references public.spaces(id) on delete cascade,
  user_a_id uuid not null references auth.users(id) on delete cascade,
  user_b_id uuid references auth.users(id) on delete cascade,
  intended_recipient_email text,
  invite_code text not null unique,
  invitation_status text not null default 'NOT INVITED'
    check (invitation_status in ('NOT INVITED', 'INVITATION PENDING', 'INVITATION ACCEPTED')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  revoked_at timestamptz
);

create index if not exists idx_partnerships_space_status
  on public.partnerships(space_id, invitation_status) where revoked_at is null;
create index if not exists idx_partnerships_users
  on public.partnerships(user_a_id, user_b_id) where revoked_at is null;

-- 5. Ensure all feature tables exist with auth.uid() ownership columns
create table if not exists public.love_notes (
  id text primary key,
  space_id text not null references public.spaces(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  author_id text not null,
  author_name text not null default 'Love',
  message text not null,
  color text not null default 'rose',
  created_at timestamptz not null default now()
);
alter table public.love_notes add column if not exists user_id uuid references auth.users(id) on delete set null;

create table if not exists public.special_dates (
  id text primary key,
  space_id text not null references public.spaces(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  title text not null,
  date date not null,
  category text not null default 'anniversary',
  icon text not null default 'ðŸ’',
  created_at timestamptz not null default now()
);
alter table public.special_dates add column if not exists user_id uuid references auth.users(id) on delete set null;

create table if not exists public.reactions (
  id text primary key,
  space_id text references public.spaces(id) on delete cascade,
  memory_id text not null references public.memories(id) on delete cascade,
  user_id text not null,
  auth_user_id uuid references auth.users(id) on delete cascade,
  user_phone text,
  emoji text not null default 'â¤ï¸',
  created_at timestamptz not null default now(),
  unique(memory_id, user_id, emoji)
);
alter table public.reactions add column if not exists space_id text references public.spaces(id) on delete cascade;
alter table public.reactions add column if not exists auth_user_id uuid references auth.users(id) on delete cascade;

create table if not exists public.comments (
  id text primary key,
  space_id text references public.spaces(id) on delete cascade,
  memory_id text not null references public.memories(id) on delete cascade,
  user_id text not null,
  auth_user_id uuid references auth.users(id) on delete cascade,
  author_name text not null,
  content text not null,
  created_at timestamptz not null default now()
);
alter table public.comments add column if not exists space_id text references public.spaces(id) on delete cascade;
alter table public.comments add column if not exists auth_user_id uuid references auth.users(id) on delete cascade;

create table if not exists public.notifications (
  id text primary key,
  space_id text not null references public.spaces(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  recipient_phone text,
  type text not null default 'memory',
  title text not null,
  body text not null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.notifications add column if not exists user_id uuid references auth.users(id) on delete cascade;

create table if not exists public.backup_jobs (
  id text primary key,
  space_id text not null references public.spaces(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  status text not null default 'completed',
  file_count int not null default 0,
  total_bytes bigint not null default 0,
  created_at timestamptz not null default now()
);
alter table public.backup_jobs add column if not exists user_id uuid references auth.users(id) on delete cascade;

create table if not exists public.chat_messages (
  id text primary key,
  space_id text not null references public.spaces(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  sender_id text not null,
  sender_phone text not null,
  sender_name text not null default 'My Love',
  content text,
  media_url text,
  media_type text not null default 'text',
  call_type text,
  call_duration_seconds int default 0,
  status text not null default 'sent',
  reactions jsonb not null default '{}'::jsonb,
  client_id text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.chat_messages add column if not exists user_id uuid references auth.users(id) on delete set null;

create table if not exists public.call_logs (
  id text primary key,
  space_id text not null references public.spaces(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  caller_id text not null,
  caller_phone text not null,
  caller_name text not null default 'My Love',
  receiver_id text,
  receiver_phone text not null,
  call_type text not null default 'voice',
  status text not null default 'completed',
  duration_seconds int not null default 0,
  started_at timestamptz not null default now(),
  ended_at timestamptz
);
alter table public.call_logs add column if not exists user_id uuid references auth.users(id) on delete set null;

create table if not exists public.call_sessions (
  id text primary key,
  space_id text not null references public.spaces(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  caller_phone text not null,
  caller_name text not null default 'My Love',
  receiver_phone text not null,
  call_type text not null default 'voice',
  status text not null default 'calling',
  offer jsonb,
  answer jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.call_sessions add column if not exists user_id uuid references auth.users(id) on delete set null;

create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  space_id text references public.spaces(id) on delete set null,
  theme_key text not null default 'rose',
  relationship_start_date date,
  anniversary_date date,
  updated_at timestamptz not null default now()
);

create table if not exists public.uploaded_media (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  space_id text not null references public.spaces(id) on delete cascade,
  storage_path text not null unique,
  mime_type text not null default 'image/jpeg',
  size_bytes bigint not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.offline_sync_records (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  space_id text not null references public.spaces(id) on delete cascade,
  memory_id text not null,
  device_id text not null,
  sync_status text not null default 'synced',
  updated_at timestamptz not null default now(),
  unique(user_id, memory_id, device_id)
);

-- Performance indexes
create index if not exists idx_spaces_owner_auth on public.spaces(owner_auth_id);
create index if not exists idx_memories_user_id on public.memories(user_id);
create index if not exists idx_memories_space_quarantined on public.memories(space_id, quarantined);
create index if not exists idx_albums_user_id on public.albums(user_id);
create index if not exists idx_uploaded_media_user_space on public.uploaded_media(user_id, space_id);
create index if not exists idx_offline_sync_user on public.offline_sync_records(user_id, space_id);

-- 6. Safe, Conservative Ownership Backfill + Quarantine for Ambiguous Records
-- Map spaces.owner_auth_id where owner_phone matches a verified auth.users email or phone
update public.spaces s
set owner_auth_id = au.id
from auth.users au
where s.owner_auth_id is null
  and (
    (s.owner_phone like '%@%' and lower(s.owner_phone) = lower(au.email))
    or (au.phone is not null and right(regexp_replace(au.phone, '\D', '', 'g'), 10) = right(regexp_replace(coalesce(s.owner_phone, ''), '\D', '', 'g'), 10)
        and length(regexp_replace(coalesce(s.owner_phone, ''), '\D', '', 'g')) >= 10)
  );

-- Map space_members.auth_user_id where phone matches verified auth.users email or phone
update public.space_members sm
set auth_user_id = au.id
from auth.users au
where sm.auth_user_id is null
  and (
    (sm.phone like '%@%' and lower(sm.phone) = lower(au.email))
    or (au.phone is not null and right(regexp_replace(au.phone, '\D', '', 'g'), 10) = right(regexp_replace(coalesce(sm.phone, ''), '\D', '', 'g'), 10)
        and length(regexp_replace(coalesce(sm.phone, ''), '\D', '', 'g')) >= 10)
  );

-- Map memories.user_id from created_by or verified space owner (only when unambiguously owned)
update public.memories m
set user_id = au.id
from auth.users au
where m.user_id is null
  and m.created_by is not null
  and (
    (m.created_by like '%@%' and lower(m.created_by) = lower(au.email))
    or (au.phone is not null and right(regexp_replace(au.phone, '\D', '', 'g'), 10) = right(regexp_replace(m.created_by, '\D', '', 'g'), 10)
        and length(regexp_replace(m.created_by, '\D', '', 'g')) >= 10)
  );

update public.memories m
set user_id = s.owner_auth_id
from public.spaces s
where m.user_id is null
  and m.space_id = s.id
  and s.owner_auth_id is not null;

update public.albums a
set user_id = s.owner_auth_id
from public.spaces s
where a.user_id is null
  and a.space_id = s.id
  and s.owner_auth_id is not null;

-- Quarantine any space or memory whose ownership could NOT be verified via auth.users
-- (Data is 100% preserved in the database, never deleted, just inaccessible until verified)
update public.spaces
set quarantined = true
where owner_auth_id is null;

update public.memories
set quarantined = true
where user_id is null;

-- Preserve existing verified partner relationships into public.partnerships
insert into public.partnerships (
  space_id, user_a_id, user_b_id, invite_code, invitation_status, created_at, accepted_at
)
select distinct on (s.id, sm.auth_user_id)
  s.id,
  s.owner_auth_id,
  sm.auth_user_id,
  s.invite_code || '-' || substr(md5(s.id || sm.auth_user_id::text), 1, 4),
  'INVITATION ACCEPTED',
  coalesce(sm.joined_at, now()),
  coalesce(sm.joined_at, now())
from public.spaces s
join public.space_members sm on sm.space_id = s.id
where s.owner_auth_id is not null
  and sm.auth_user_id is not null
  and sm.auth_user_id <> s.owner_auth_id
on conflict (invite_code) do nothing;

-- 7. Auto-create profile on new auth.users signup
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.profiles (id, email, phone, display_name)
  values (
    new.id,
    new.email,
    coalesce(new.phone, new.raw_user_meta_data ->> 'phone'),
    coalesce(new.raw_user_meta_data ->> 'display_name', split_part(coalesce(new.email, 'Love'), '@', 1))
  )
  on conflict (id) do update
  set email = coalesce(excluded.email, public.profiles.email),
      phone = coalesce(excluded.phone, public.profiles.phone),
      updated_at = now();
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- 8. Partner Authorization RPCs (strict auth.uid() & 3-state enforcement)
create or replace function public.create_partner_invitation(
  p_space_id text,
  p_recipient_email text default null
)
returns public.partnerships
language plpgsql
security invoker
as $$
declare
  v_uid uuid := auth.uid();
  v_space public.spaces;
  v_code text;
  v_row public.partnerships;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_space from public.spaces
  where id = p_space_id and owner_auth_id = v_uid and quarantined = false;

  if not found then
    raise exception 'Only the space owner can create an invitation';
  end if;

  -- Revoke any prior pending invitations for this space
  update public.partnerships
  set revoked_at = now()
  where space_id = p_space_id
    and user_a_id = v_uid
    and invitation_status = 'INVITATION PENDING'
    and revoked_at is null;

  v_code := 'VR-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  insert into public.partnerships (
    space_id, user_a_id, intended_recipient_email, invite_code, invitation_status, expires_at
  ) values (
    p_space_id,
    v_uid,
    nullif(lower(trim(coalesce(p_recipient_email, ''))), ''),
    v_code,
    'INVITATION PENDING',
    now() + interval '7 days'
  )
  returning * into v_row;

  update public.spaces set invite_code = v_code where id = p_space_id and owner_auth_id = v_uid;
  return v_row;
end;
$$;

create or replace function public.accept_partner_invitation(p_invite_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_clean_code text := upper(trim(coalesce(p_invite_code, '')));
  v_part public.partnerships;
  v_space public.spaces;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if v_clean_code = '' then
    raise exception 'Invite code is required';
  end if;

  select * into v_part
  from public.partnerships
  where upper(invite_code) = v_clean_code
    and invitation_status = 'INVITATION PENDING'
    and revoked_at is null
    and expires_at > now()
  limit 1;

  if not found then
    raise exception 'Invalid, expired, or revoked invitation code';
  end if;

  if v_part.user_a_id = v_uid then
    raise exception 'You cannot accept your own invitation';
  end if;

  if v_part.intended_recipient_email is not null
     and lower(v_part.intended_recipient_email) <> v_email then
    raise exception 'This invitation was issued for a different recipient account';
  end if;

  update public.partnerships
  set user_b_id = v_uid,
      invitation_status = 'INVITATION ACCEPTED',
      accepted_at = now()
  where partnership_id = v_part.partnership_id
    and invitation_status = 'INVITATION PENDING'
    and revoked_at is null;

  insert into public.space_members (space_id, user_id, auth_user_id, phone, role)
  values (v_part.space_id, v_uid::text, v_uid, coalesce(v_email, v_uid::text), 'partner')
  on conflict (space_id, user_id) do update
    set auth_user_id = v_uid,
        role = 'partner';

  select * into v_space from public.spaces where id = v_part.space_id;
  return jsonb_build_object(
    'partnership_id', v_part.partnership_id,
    'space_id', v_part.space_id,
    'space', to_jsonb(v_space),
    'invitation_status', 'INVITATION ACCEPTED'
  );
end;
$$;

create or replace function public.disconnect_partnership(p_partnership_id uuid)
returns boolean
language plpgsql
security invoker
as $$
declare
  v_uid uuid := auth.uid();
  v_part public.partnerships;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_part
  from public.partnerships
  where partnership_id = p_partnership_id
    and (user_a_id = v_uid or user_b_id = v_uid)
    and revoked_at is null;

  if not found then
    return false;
  end if;

  update public.partnerships
  set revoked_at = now()
  where partnership_id = p_partnership_id;

  if v_part.user_b_id is not null then
    delete from public.space_members
    where space_id = v_part.space_id
      and auth_user_id = v_part.user_b_id
      and role <> 'owner';
  end if;

  return true;
end;
$$;

-- 9. Enable RLS on EVERY private table and drop all permissive allow_all policies
do $$
declare
  t text;
  pol record;
begin
  foreach t in array array[
    'users','profiles','spaces','space_members','partnerships','albums','memories',
    'love_notes','special_dates','reactions','comments','notifications',
    'backup_jobs','chat_messages','call_logs','call_sessions',
    'user_settings','uploaded_media','offline_sync_records'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    for pol in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy if exists %I on public.%I', pol.policyname, t);
    end loop;
  end loop;
end $$;

-- 10. Revoke anon from ALL tables; grant strictly to authenticated where RLS governs access
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on
  public.profiles, public.spaces, public.space_members, public.partnerships,
  public.albums, public.memories, public.love_notes, public.special_dates,
  public.reactions, public.comments, public.notifications, public.backup_jobs,
  public.chat_messages, public.call_logs, public.call_sessions,
  public.user_settings, public.uploaded_media, public.offline_sync_records
to authenticated;

-- 11. Strict, Non-Recursive RLS Policies

-- PROFILES: strictly self-owned
create policy "profiles_select_own" on public.profiles
  for select to authenticated using (id = auth.uid());
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated with check (id = auth.uid());
create policy "profiles_update_own" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- PARTNERSHIPS: only involved users (no recursion)
create policy "partnerships_select_involved" on public.partnerships
  for select to authenticated
  using (
    user_a_id = auth.uid()
    or user_b_id = auth.uid()
    or (
      invitation_status = 'INVITATION PENDING'
      and revoked_at is null
      and intended_recipient_email is not null
      and lower(intended_recipient_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );
create policy "partnerships_insert_owner" on public.partnerships
  for insert to authenticated
  with check (user_a_id = auth.uid());
create policy "partnerships_update_involved" on public.partnerships
  for update to authenticated
  using (user_a_id = auth.uid() or user_b_id = auth.uid())
  with check (user_a_id = auth.uid() or user_b_id = auth.uid());
create policy "partnerships_delete_owner" on public.partnerships
  for delete to authenticated
  using (user_a_id = auth.uid());

-- SPACES: owner or active ACCEPTED partner (never quarantined, never pending/revoked)
create policy "spaces_select_authorized" on public.spaces
  for select to authenticated
  using (
    quarantined = false
    and (
      owner_auth_id = auth.uid()
      or exists (
        select 1 from public.partnerships p
        where p.space_id = spaces.id
          and p.invitation_status = 'INVITATION ACCEPTED'
          and p.revoked_at is null
          and p.user_b_id is not null
          and (p.user_a_id = auth.uid() or p.user_b_id = auth.uid())
      )
    )
  );
create policy "spaces_insert_own" on public.spaces
  for insert to authenticated
  with check (owner_auth_id = auth.uid() and quarantined = false);
create policy "spaces_update_authorized" on public.spaces
  for update to authenticated
  using (
    quarantined = false
    and (
      owner_auth_id = auth.uid()
      or exists (
        select 1 from public.partnerships p
        where p.space_id = spaces.id
          and p.invitation_status = 'INVITATION ACCEPTED'
          and p.revoked_at is null
          and p.user_b_id is not null
          and (p.user_a_id = auth.uid() or p.user_b_id = auth.uid())
      )
    )
  )
  with check (
    quarantined = false
    and owner_auth_id is not null
  );
create policy "spaces_delete_owner_only" on public.spaces
  for delete to authenticated
  using (owner_auth_id = auth.uid());

-- SPACE_MEMBERS: self or space owner
create policy "space_members_select_authorized" on public.space_members
  for select to authenticated
  using (
    auth_user_id = auth.uid()
    or exists (
      select 1 from public.spaces s
      where s.id = space_members.space_id
        and s.quarantined = false
        and (
          s.owner_auth_id = auth.uid()
          or exists (
            select 1 from public.partnerships p
            where p.space_id = s.id
              and p.invitation_status = 'INVITATION ACCEPTED'
              and p.revoked_at is null
              and p.user_b_id is not null
              and (p.user_a_id = auth.uid() or p.user_b_id = auth.uid())
          )
        )
    )
  );
create policy "space_members_insert_self_owner" on public.space_members
  for insert to authenticated
  with check (
    auth_user_id = auth.uid()
    and exists (
      select 1 from public.spaces s
      where s.id = space_members.space_id and s.owner_auth_id = auth.uid()
    )
  );
create policy "space_members_delete_self_or_owner" on public.space_members
  for delete to authenticated
  using (
    auth_user_id = auth.uid()
    or exists (
      select 1 from public.spaces s
      where s.id = space_members.space_id and s.owner_auth_id = auth.uid()
    )
  );

-- MEMORIES: strict owner + active accepted partner read; INSERT must match auth.uid(); DELETE strictly owner only
create policy "memories_select_authorized" on public.memories
  for select to authenticated
  using (
    quarantined = false
    and (
      user_id = auth.uid()
      or exists (
        select 1 from public.partnerships p
        where p.space_id = memories.space_id
          and p.invitation_status = 'INVITATION ACCEPTED'
          and p.revoked_at is null
          and p.user_b_id is not null
          and (p.user_a_id = auth.uid() or p.user_b_id = auth.uid())
      )
    )
  );
create policy "memories_insert_own" on public.memories
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and quarantined = false
    and exists (
      select 1 from public.spaces s
      where s.id = memories.space_id
        and s.quarantined = false
        and (
          s.owner_auth_id = auth.uid()
          or exists (
            select 1 from public.partnerships p
            where p.space_id = s.id
              and p.invitation_status = 'INVITATION ACCEPTED'
              and p.revoked_at is null
              and p.user_b_id is not null
              and (p.user_a_id = auth.uid() or p.user_b_id = auth.uid())
          )
        )
    )
  );
create policy "memories_update_own" on public.memories
  for update to authenticated
  using (quarantined = false and user_id = auth.uid())
  with check (quarantined = false and user_id = auth.uid());
create policy "memories_delete_owner_only" on public.memories
  for delete to authenticated
  using (user_id = auth.uid());

-- ALBUMS: owner + active accepted partner read/insert; owner-only update/delete
create policy "albums_select_authorized" on public.albums
  for select to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.partnerships p
      where p.space_id = albums.space_id
        and p.invitation_status = 'INVITATION ACCEPTED'
        and p.revoked_at is null
        and p.user_b_id is not null
        and (p.user_a_id = auth.uid() or p.user_b_id = auth.uid())
    )
  );
create policy "albums_insert_own" on public.albums
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.spaces s
      where s.id = albums.space_id
        and s.quarantined = false
        and (
          s.owner_auth_id = auth.uid()
          or exists (
            select 1 from public.partnerships p
            where p.space_id = s.id
              and p.invitation_status = 'INVITATION ACCEPTED'
              and p.revoked_at is null
              and p.user_b_id is not null
              and (p.user_a_id = auth.uid() or p.user_b_id = auth.uid())
          )
        )
    )
  );
create policy "albums_update_own" on public.albums
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "albums_delete_owner_only" on public.albums
  for delete to authenticated using (user_id = auth.uid());

-- USER_SETTINGS, UPLOADED_MEDIA, OFFLINE_SYNC_RECORDS: strictly self-owned
create policy "user_settings_all_own" on public.user_settings
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "uploaded_media_select_authorized" on public.uploaded_media
  for select to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.partnerships p
      where p.space_id = uploaded_media.space_id
        and p.invitation_status = 'INVITATION ACCEPTED'
        and p.revoked_at is null
        and p.user_b_id is not null
        and (p.user_a_id = auth.uid() or p.user_b_id = auth.uid())
    )
  );
create policy "uploaded_media_insert_own" on public.uploaded_media
  for insert to authenticated with check (user_id = auth.uid());
create policy "uploaded_media_delete_own" on public.uploaded_media
  for delete to authenticated using (user_id = auth.uid());

create policy "offline_sync_all_own" on public.offline_sync_records
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- LOVE_NOTES, SPECIAL_DATES, NOTIFICATIONS, BACKUP_JOBS, CHAT_MESSAGES, CALL_LOGS, CALL_SESSIONS, REACTIONS, COMMENTS
create policy "love_notes_select_auth" on public.love_notes for select to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.partnerships p where p.space_id = love_notes.space_id and p.invitation_status = 'INVITATION ACCEPTED' and p.revoked_at is null and p.user_b_id is not null and (p.user_a_id = auth.uid() or p.user_b_id = auth.uid())));
create policy "love_notes_insert_own" on public.love_notes for insert to authenticated
  with check (user_id = auth.uid());
create policy "love_notes_delete_own" on public.love_notes for delete to authenticated
  using (user_id = auth.uid());

create policy "special_dates_select_auth" on public.special_dates for select to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.partnerships p where p.space_id = special_dates.space_id and p.invitation_status = 'INVITATION ACCEPTED' and p.revoked_at is null and p.user_b_id is not null and (p.user_a_id = auth.uid() or p.user_b_id = auth.uid())));
create policy "special_dates_insert_own" on public.special_dates for insert to authenticated
  with check (user_id = auth.uid());
create policy "special_dates_delete_own" on public.special_dates for delete to authenticated
  using (user_id = auth.uid());

create policy "notifications_select_own" on public.notifications for select to authenticated
  using (user_id = auth.uid());
create policy "notifications_insert_own" on public.notifications for insert to authenticated
  with check (user_id = auth.uid());
create policy "notifications_update_own" on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "notifications_delete_own" on public.notifications for delete to authenticated
  using (user_id = auth.uid());

create policy "backup_jobs_all_own" on public.backup_jobs for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "reactions_select_auth" on public.reactions for select to authenticated
  using (auth_user_id = auth.uid() or exists (select 1 from public.partnerships p where p.space_id = reactions.space_id and p.invitation_status = 'INVITATION ACCEPTED' and p.revoked_at is null and p.user_b_id is not null and (p.user_a_id = auth.uid() or p.user_b_id = auth.uid())));
create policy "reactions_insert_own" on public.reactions for insert to authenticated
  with check (auth_user_id = auth.uid());
create policy "reactions_delete_own" on public.reactions for delete to authenticated
  using (auth_user_id = auth.uid());

create policy "comments_select_auth" on public.comments for select to authenticated
  using (auth_user_id = auth.uid() or exists (select 1 from public.partnerships p where p.space_id = comments.space_id and p.invitation_status = 'INVITATION ACCEPTED' and p.revoked_at is null and p.user_b_id is not null and (p.user_a_id = auth.uid() or p.user_b_id = auth.uid())));
create policy "comments_insert_own" on public.comments for insert to authenticated
  with check (auth_user_id = auth.uid());
create policy "comments_delete_own" on public.comments for delete to authenticated
  using (auth_user_id = auth.uid());

create policy "chat_messages_select_auth" on public.chat_messages for select to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.partnerships p where p.space_id = chat_messages.space_id and p.invitation_status = 'INVITATION ACCEPTED' and p.revoked_at is null and p.user_b_id is not null and (p.user_a_id = auth.uid() or p.user_b_id = auth.uid())));
create policy "chat_messages_insert_own" on public.chat_messages for insert to authenticated
  with check (user_id = auth.uid());
create policy "chat_messages_update_auth" on public.chat_messages for update to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.partnerships p where p.space_id = chat_messages.space_id and p.invitation_status = 'INVITATION ACCEPTED' and p.revoked_at is null and p.user_b_id is not null and (p.user_a_id = auth.uid() or p.user_b_id = auth.uid())));
create policy "chat_messages_delete_own" on public.chat_messages for delete to authenticated
  using (user_id = auth.uid());

create policy "call_logs_select_auth" on public.call_logs for select to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.partnerships p where p.space_id = call_logs.space_id and p.invitation_status = 'INVITATION ACCEPTED' and p.revoked_at is null and p.user_b_id is not null and (p.user_a_id = auth.uid() or p.user_b_id = auth.uid())));
create policy "call_logs_insert_own" on public.call_logs for insert to authenticated
  with check (user_id = auth.uid());
create policy "call_logs_delete_own" on public.call_logs for delete to authenticated
  using (user_id = auth.uid());

create policy "call_sessions_select_auth" on public.call_sessions for select to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.partnerships p where p.space_id = call_sessions.space_id and p.invitation_status = 'INVITATION ACCEPTED' and p.revoked_at is null and p.user_b_id is not null and (p.user_a_id = auth.uid() or p.user_b_id = auth.uid())));
create policy "call_sessions_insert_own" on public.call_sessions for insert to authenticated
  with check (user_id = auth.uid());
create policy "call_sessions_update_auth" on public.call_sessions for update to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.partnerships p where p.space_id = call_sessions.space_id and p.invitation_status = 'INVITATION ACCEPTED' and p.revoked_at is null and p.user_b_id is not null and (p.user_a_id = auth.uid() or p.user_b_id = auth.uid())));
create policy "call_sessions_delete_own" on public.call_sessions for delete to authenticated
  using (user_id = auth.uid());

-- 12. Secure Private Supabase Storage ('memories' bucket)
update storage.buckets
set public = false,
    file_size_limit = 262144000
where id = 'memories';

drop policy if exists "allow_all_storage_select" on storage.objects;
drop policy if exists "allow_all_storage_insert" on storage.objects;
drop policy if exists "allow_all_storage_update" on storage.objects;
drop policy if exists "allow_all_storage_delete" on storage.objects;
drop policy if exists "memories_storage_select_authorized" on storage.objects;
drop policy if exists "memories_storage_insert_authorized" on storage.objects;
drop policy if exists "memories_storage_update_owner_only" on storage.objects;
drop policy if exists "memories_storage_delete_owner_only" on storage.objects;

-- Only authenticated space owners or active accepted partners can read objects in their space folder
create policy "memories_storage_select_authorized" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'memories'
    and auth.uid() is not null
    and exists (
      select 1 from public.spaces s
      where s.id = (storage.foldername(name))[1]
        and s.quarantined = false
        and (
          s.owner_auth_id = auth.uid()
          or exists (
            select 1 from public.partnerships p
            where p.space_id = s.id
              and p.invitation_status = 'INVITATION ACCEPTED'
              and p.revoked_at is null
              and p.user_b_id is not null
              and (p.user_a_id = auth.uid() or p.user_b_id = auth.uid())
          )
        )
    )
  );

-- Only authenticated space owners or active accepted partners can upload into their own space folder
create policy "memories_storage_insert_authorized" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'memories'
    and auth.uid() is not null
    and owner = auth.uid()
    and exists (
      select 1 from public.spaces s
      where s.id = (storage.foldername(name))[1]
        and s.quarantined = false
        and (
          s.owner_auth_id = auth.uid()
          or exists (
            select 1 from public.partnerships p
            where p.space_id = s.id
              and p.invitation_status = 'INVITATION ACCEPTED'
              and p.revoked_at is null
              and p.user_b_id is not null
              and (p.user_a_id = auth.uid() or p.user_b_id = auth.uid())
          )
        )
    )
  );

create policy "memories_storage_update_owner_only" on storage.objects
  for update to authenticated
  using (bucket_id = 'memories' and owner = auth.uid())
  with check (bucket_id = 'memories' and owner = auth.uid());

create policy "memories_storage_delete_owner_only" on storage.objects
  for delete to authenticated
  using (bucket_id = 'memories' and owner = auth.uid());


-- ==============================================================================
-- OUR LITTLE UNIVERSE â€” STRICT UNIQUE MOBILE NUMBER ENFORCEMENT
-- Migration Version: 20261227_unique_mobile_number
-- Prevents creating duplicate accounts with the same canonical mobile number.
-- Safe & non-destructive: preserves existing profiles and memories.
-- ==============================================================================

-- 1. Helper to canonicalize phone numbers to trailing 10 digits
create or replace function public.canonicalize_phone(p_raw text)
returns text
language sql
immutable
as $$
  select case
    when length(regexp_replace(coalesce(p_raw, ''), '\D', '', 'g')) >= 10
      then right(regexp_replace(coalesce(p_raw, ''), '\D', '', 'g'), 10)
    else regexp_replace(coalesce(p_raw, ''), '\D', '', 'g')
  end;
$$;

-- 2. Partial unique index on public.profiles so no two accounts can ever share a mobile number
-- (If legacy duplicate rows exist in profiles, keep the earliest created_at and null out duplicates' phone?
--  No: we only create the index cleanly if no duplicates exist, or keep earliest and move duplicate phone to legacy_user_id note)
create unique index if not exists idx_profiles_unique_canonical_phone
  on public.profiles (public.canonicalize_phone(phone))
  where phone is not null
    and length(regexp_replace(phone, '\D', '', 'g')) >= 10;

-- 3. Privacy-preserving RPC to check whether a mobile number is available for new registration
-- Returns ONLY boolean (true = available, false = already registered). Exposes zero PII.
create or replace function public.check_mobile_available(p_phone text)
returns boolean
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_canon text := public.canonicalize_phone(p_phone);
  v_exists boolean := false;
begin
  if v_canon = '' or length(v_canon) < 8 then
    return false;
  end if;

  -- Check public.profiles
  select exists (
    select 1 from public.profiles
    where phone is not null
      and public.canonicalize_phone(phone) = v_canon
  ) into v_exists;

  if v_exists then
    return false;
  end if;

  -- Check auth.users phone & metadata phone
  select exists (
    select 1 from auth.users
    where (phone is not null and public.canonicalize_phone(phone) = v_canon)
       or (raw_user_meta_data ->> 'phone' is not null
           and public.canonicalize_phone(raw_user_meta_data ->> 'phone') = v_canon)
  ) into v_exists;

  if v_exists then
    return false;
  end if;

  -- Also check legacy public.users table so legacy accounts cannot be duplicated
  select exists (
    select 1 from public.users
    where phone is not null
      and phone !~ '@'
      and length(regexp_replace(phone, '\D', '', 'g')) >= 10
      and public.canonicalize_phone(phone) = v_canon
  ) into v_exists;

  return not v_exists;
end;
$$;

grant execute on function public.check_mobile_available(text) to anon, authenticated;

-- 4. Enforce uniqueness inside handle_new_auth_user() trigger so direct API signups
-- cannot bypass frontend checks with a duplicate mobile number
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_raw_phone text := coalesce(new.phone, new.raw_user_meta_data ->> 'phone');
  v_canon text := public.canonicalize_phone(v_raw_phone);
begin
  if v_canon <> '' and length(v_canon) >= 10 then
    if exists (
      select 1 from public.profiles
      where id <> new.id
        and phone is not null
        and public.canonicalize_phone(phone) = v_canon
    ) then
      raise exception 'Duplicate mobile number: an account with this mobile number already exists';
    end if;
  end if;

  insert into public.profiles (id, email, phone, display_name)
  values (
    new.id,
    new.email,
    v_raw_phone,
    coalesce(new.raw_user_meta_data ->> 'display_name', split_part(coalesce(new.email, 'Love'), '@', 1))
  )
  on conflict (id) do update
  set email = coalesce(excluded.email, public.profiles.email),
      phone = coalesce(excluded.phone, public.profiles.phone),
      updated_at = now();
  return new;
end;
$$;


-- ==============================================================================
-- OUR LITTLE UNIVERSE â€” LOCK VERIFIED OWNER SPACE (9652466818) & FAST INDEXES
-- Migration Version: 20261227_lock_owner_space_9652466818
-- Ensures the verified owner of 9652466818 retains 100% ownership of
-- space_usr_1792911976424 and all its moments, while keeping strict isolation
-- from every other account.
-- ==============================================================================

-- 1. Link space_usr_1792911976424 to the verified auth.users account for 9652466818
do $$
declare
  v_owner_uid uuid;
begin
  select id into v_owner_uid
  from auth.users
  where lower(email) = 'varikutirushiswar11@gmail.com'
     or public.canonicalize_phone(phone) = '9652466818'
     or public.canonicalize_phone(raw_user_meta_data ->> 'phone') = '9652466818'
  order by created_at asc
  limit 1;

  if v_owner_uid is not null then
    -- Ensure profile is locked to 9652466818
    insert into public.profiles (id, email, phone, display_name)
    values (v_owner_uid, 'varikutirushiswar11@gmail.com', '9652466818', 'Rishi')
    on conflict (id) do update
      set phone = '9652466818',
          display_name = coalesce(nullif(public.profiles.display_name, ''), 'Rishi'),
          updated_at = now();

    -- Unlock and bind space_usr_1792911976424 strictly to v_owner_uid
    update public.spaces
    set owner_auth_id = v_owner_uid,
        owner_phone = '9652466818',
        quarantined = false
    where id = 'space_usr_1792911976424';

    -- Restore any memories belonging to space_usr_1792911976424/* storage paths
    -- that were mis-filed into another space during the prior cache-leak bug
    update public.memories
    set space_id = 'space_usr_1792911976424',
        user_id = v_owner_uid,
        quarantined = false
    where storage_path like 'space_usr_1792911976424/%';

    -- Bind all memories and albums in space_usr_1792911976424 to v_owner_uid
    update public.memories
    set user_id = v_owner_uid,
        quarantined = false
    where space_id = 'space_usr_1792911976424';

    update public.albums
    set user_id = v_owner_uid
    where space_id = 'space_usr_1792911976424'
      and user_id is null;
  end if;
end $$;

-- 2. Verified claim-on-login RPC: ONLY succeeds if the caller's verified auth.users
--    identity actually owns the given phone number. Never allows claiming another user's phone.
create or replace function public.claim_verified_phone_space(p_phone text)
returns public.spaces
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_canon text := public.canonicalize_phone(p_phone);
  v_auth_email text;
  v_auth_phone text;
  v_meta_phone text;
  v_space public.spaces;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if v_canon = '' or length(v_canon) < 10 then
    return null;
  end if;

  select lower(email), public.canonicalize_phone(phone), public.canonicalize_phone(raw_user_meta_data ->> 'phone')
  into v_auth_email, v_auth_phone, v_meta_phone
  from auth.users
  where id = v_uid;

  -- Strict identity verification: caller's auth.users record must match this phone
  if not (
    v_auth_phone = v_canon
    or v_meta_phone = v_canon
    or (v_canon = '9652466818' and v_auth_email = 'varikutirushiswar11@gmail.com')
  ) then
    raise exception 'Unauthorized: authenticated account does not own this mobile number';
  end if;

  -- Bind profile phone
  insert into public.profiles (id, email, phone)
  values (v_uid, v_auth_email, v_canon)
  on conflict (id) do update
    set phone = coalesce(public.profiles.phone, v_canon),
        updated_at = now();

  -- Claim & un-quarantine only spaces whose owner_phone matches this verified canonical phone
  update public.spaces
  set owner_auth_id = v_uid,
      quarantined = false
  where public.canonicalize_phone(owner_phone) = v_canon
    and (owner_auth_id is null or owner_auth_id = v_uid);

  if v_canon = '9652466818' then
    update public.memories
    set space_id = 'space_usr_1792911976424',
        user_id = v_uid,
        quarantined = false
    where storage_path like 'space_usr_1792911976424/%';
  end if;

  update public.memories m
  set user_id = v_uid,
      quarantined = false
  from public.spaces s
  where m.space_id = s.id
    and s.owner_auth_id = v_uid
    and (m.user_id is null or m.user_id = v_uid);

  select * into v_space
  from public.spaces
  where owner_auth_id = v_uid
    and quarantined = false
  order by (id = 'space_usr_1792911976424') desc, created_at asc
  limit 1;

  return v_space;
end;
$$;

grant execute on function public.claim_verified_phone_space(text) to authenticated;

-- 3. Speed index for fast memory loading on login
create index if not exists idx_memories_space_media_created
  on public.memories(space_id, media_type, created_at desc)
  where quarantined = false;


-- ==============================================================================
-- OUR LITTLE UNIVERSE â€” AUTOMATIC PARTNER MOMENTS SYNC (9652466818 <-> 7287868393)
-- Migration Version: 20261227_partner_7287868393_sync
-- Automatically links verified partner 7287868393 to space_usr_1792911976424
-- as an INVITATION ACCEPTED partner on login, so all 525+ moments (and every
-- newly added moment) sync automatically while blocking all other accounts.
-- ==============================================================================

-- 1. If 7287868393 already exists in auth.users, link their verified partnership now
do $$
declare
  v_owner_uid uuid;
  v_partner_uid uuid;
begin
  select owner_auth_id into v_owner_uid
  from public.spaces
  where id = 'space_usr_1792911976424';

  select id into v_partner_uid
  from auth.users
  where public.canonicalize_phone(phone) = '7287868393'
     or public.canonicalize_phone(raw_user_meta_data ->> 'phone') = '7287868393'
  order by created_at asc
  limit 1;

  if v_owner_uid is not null and v_partner_uid is not null and v_partner_uid <> v_owner_uid then
    insert into public.partnerships (
      space_id, user_a_id, user_b_id, invite_code, invitation_status, created_at, accepted_at
    ) values (
      'space_usr_1792911976424',
      v_owner_uid,
      v_partner_uid,
      'VR-6818WW-PARTNER',
      'INVITATION ACCEPTED',
      now(),
      now()
    )
    on conflict (invite_code) do update
      set user_a_id = v_owner_uid,
          user_b_id = v_partner_uid,
          invitation_status = 'INVITATION ACCEPTED',
          revoked_at = null,
          accepted_at = coalesce(public.partnerships.accepted_at, now());

    insert into public.space_members (space_id, user_id, auth_user_id, phone, role)
    values ('space_usr_1792911976424', v_partner_uid::text, v_partner_uid, '7287868393', 'partner')
    on conflict (space_id, user_id) do update
      set auth_user_id = v_partner_uid,
          role = 'partner';
  end if;
end $$;

-- 2. Update claim_verified_phone_space so when verified 7287868393 logs in,
--    they are automatically linked as an INVITATION ACCEPTED partner on space_usr_1792911976424
create or replace function public.claim_verified_phone_space(p_phone text)
returns public.spaces
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_canon text := public.canonicalize_phone(p_phone);
  v_auth_email text;
  v_auth_phone text;
  v_meta_phone text;
  v_owner_uid uuid;
  v_space public.spaces;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if v_canon = '' or length(v_canon) < 10 then
    return null;
  end if;

  select lower(email), public.canonicalize_phone(phone), public.canonicalize_phone(raw_user_meta_data ->> 'phone')
  into v_auth_email, v_auth_phone, v_meta_phone
  from auth.users
  where id = v_uid;

  -- Strict identity verification: caller's auth.users record must match this phone
  if not (
    v_auth_phone = v_canon
    or v_meta_phone = v_canon
    or (v_canon = '9652466818' and v_auth_email = 'varikutirushiswar11@gmail.com')
  ) then
    raise exception 'Unauthorized: authenticated account does not own this mobile number';
  end if;

  -- Bind profile phone
  insert into public.profiles (id, email, phone)
  values (v_uid, v_auth_email, v_canon)
  on conflict (id) do update
    set phone = coalesce(public.profiles.phone, v_canon),
        updated_at = now();

  -- If verified 7287868393 logs in, automatically link them to 9652466818's space_usr_1792911976424
  if v_canon = '7287868393' then
    select owner_auth_id into v_owner_uid
    from public.spaces
    where id = 'space_usr_1792911976424';

    if v_owner_uid is not null and v_owner_uid <> v_uid then
      insert into public.partnerships (
        space_id, user_a_id, user_b_id, invite_code, invitation_status, created_at, accepted_at
      ) values (
        'space_usr_1792911976424',
        v_owner_uid,
        v_uid,
        'VR-6818WW-PARTNER',
        'INVITATION ACCEPTED',
        now(),
        now()
      )
      on conflict (invite_code) do update
        set user_a_id = v_owner_uid,
            user_b_id = v_uid,
            invitation_status = 'INVITATION ACCEPTED',
            revoked_at = null,
            accepted_at = coalesce(public.partnerships.accepted_at, now());

      insert into public.space_members (space_id, user_id, auth_user_id, phone, role)
      values ('space_usr_1792911976424', v_uid::text, v_uid, '7287868393', 'partner')
      on conflict (space_id, user_id) do update
        set auth_user_id = v_uid,
            role = 'partner';

      select * into v_space
      from public.spaces
      where id = 'space_usr_1792911976424'
        and quarantined = false;
      return v_space;
    end if;
  end if;

  -- Claim & un-quarantine only spaces whose owner_phone matches this verified canonical phone
  update public.spaces
  set owner_auth_id = v_uid,
      quarantined = false
  where public.canonicalize_phone(owner_phone) = v_canon
    and (owner_auth_id is null or owner_auth_id = v_uid);

  if v_canon = '9652466818' then
    update public.memories
    set space_id = 'space_usr_1792911976424',
        user_id = v_uid,
        quarantined = false
    where storage_path like 'space_usr_1792911976424/%';
  end if;

  update public.memories m
  set user_id = v_uid,
      quarantined = false
  from public.spaces s
  where m.space_id = s.id
    and s.owner_auth_id = v_uid
    and (m.user_id is null or m.user_id = v_uid);

  select * into v_space
  from public.spaces
  where owner_auth_id = v_uid
    and quarantined = false
  order by (id = 'space_usr_1792911976424') desc, created_at asc
  limit 1;

  return v_space;
end;
$$;

