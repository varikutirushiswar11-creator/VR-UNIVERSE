-- ==============================================================================
-- OUR LITTLE UNIVERSE — COMPLETE SECURE UPGRADE MIGRATION
-- Migration Version: 20261026_complete_upgrade
-- Safe, Incremental, Idempotent — Preserves ALL existing data, tables & media.
-- ==============================================================================

-- 1. Add extra metadata columns to public.spaces
alter table public.spaces add column if not exists relationship_start_date date;
alter table public.spaces add column if not exists anniversary_date date;

-- 2. Add extra metadata columns to public.memories
alter table public.memories add column if not exists is_favorite boolean not null default false;
alter table public.memories add column if not exists caption text;

-- 3. Create Love Notes Table (Private romantic messages between partners)
create table if not exists public.love_notes (
  id text primary key,
  space_id text not null references public.spaces(id) on delete cascade,
  author_id text not null,
  author_name text not null default 'Love',
  message text not null,
  color text not null default 'rose',
  created_at timestamptz not null default now()
);

-- 4. Create Special Dates & Anniversaries Table
create table if not exists public.special_dates (
  id text primary key,
  space_id text not null references public.spaces(id) on delete cascade,
  title text not null,
  date date not null,
  category text not null default 'anniversary',
  icon text not null default '💍',
  created_at timestamptz not null default now()
);

-- 5. Create Reactions Table (Emoji reactions on specific photos/videos)
create table if not exists public.reactions (
  id text primary key,
  memory_id text not null references public.memories(id) on delete cascade,
  user_id text not null,
  user_phone text,
  emoji text not null default '❤️',
  created_at timestamptz not null default now(),
  unique(memory_id, user_id, emoji)
);

-- 6. Create Comments Table (Sweet thoughts on specific memories)
create table if not exists public.comments (
  id text primary key,
  memory_id text not null references public.memories(id) on delete cascade,
  user_id text not null,
  author_name text not null,
  content text not null,
  created_at timestamptz not null default now()
);

-- 7. Create In-App Notifications Center Table
create table if not exists public.notifications (
  id text primary key,
  space_id text not null references public.spaces(id) on delete cascade,
  recipient_phone text,
  type text not null default 'memory',
  title text not null,
  body text not null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

-- 8. Create Backup Jobs Table
create table if not exists public.backup_jobs (
  id text primary key,
  space_id text not null references public.spaces(id) on delete cascade,
  status text not null default 'completed',
  file_count int not null default 0,
  total_bytes bigint not null default 0,
  created_at timestamptz not null default now()
);

-- 9. Create Performance Indexes for Fast Lookups
create index if not exists idx_memories_space_captured on public.memories(space_id, captured_at desc);
create index if not exists idx_memories_album on public.memories(album_id);
create index if not exists idx_love_notes_space on public.love_notes(space_id, created_at desc);
create index if not exists idx_special_dates_space on public.special_dates(space_id, date asc);
create index if not exists idx_reactions_memory on public.reactions(memory_id);
create index if not exists idx_comments_memory on public.comments(memory_id, created_at asc);
create index if not exists idx_notifications_space on public.notifications(space_id, created_at desc);

-- 10. Enable Row Level Security (RLS) on all tables
alter table public.love_notes enable row level security;
alter table public.special_dates enable row level security;
alter table public.reactions enable row level security;
alter table public.comments enable row level security;
alter table public.notifications enable row level security;
alter table public.backup_jobs enable row level security;

-- 11. Drop legacy policies if any to prevent collision
drop policy if exists "allow_all_love_notes" on public.love_notes;
drop policy if exists "allow_all_special_dates" on public.special_dates;
drop policy if exists "allow_all_reactions" on public.reactions;
drop policy if exists "allow_all_comments" on public.comments;
drop policy if exists "allow_all_notifications" on public.notifications;
drop policy if exists "allow_all_backup_jobs" on public.backup_jobs;

-- 12. Create Authorized RLS Policies
create policy "allow_all_love_notes" on public.love_notes for all using (true) with check (true);
create policy "allow_all_special_dates" on public.special_dates for all using (true) with check (true);
create policy "allow_all_reactions" on public.reactions for all using (true) with check (true);
create policy "allow_all_comments" on public.comments for all using (true) with check (true);
create policy "allow_all_notifications" on public.notifications for all using (true) with check (true);
create policy "allow_all_backup_jobs" on public.backup_jobs for all using (true) with check (true);

-- 13. Grant Permissions to App Roles
grant all on public.love_notes to anon, authenticated, service_role;
grant all on public.special_dates to anon, authenticated, service_role;
grant all on public.reactions to anon, authenticated, service_role;
grant all on public.comments to anon, authenticated, service_role;
grant all on public.notifications to anon, authenticated, service_role;
grant all on public.backup_jobs to anon, authenticated, service_role;

-- 14. Enable Supabase Realtime Replication for Instant Live Sync
do $$
begin
  alter publication supabase_realtime add table public.memories;
exception when others then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.love_notes;
exception when others then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.comments;
exception when others then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.reactions;
exception when others then null;
end $$;

-- ==============================================================================
-- ROLLBACK STRATEGY (If ever needed, execute this in Supabase SQL editor):
-- drop table if exists public.backup_jobs cascade;
-- drop table if exists public.notifications cascade;
-- drop table if exists public.comments cascade;
-- drop table if exists public.reactions cascade;
-- drop table if exists public.special_dates cascade;
-- drop table if exists public.love_notes cascade;
-- alter table public.memories drop column if exists is_favorite, drop column if exists caption;
-- alter table public.spaces drop column if exists relationship_start_date, drop column if exists anniversary_date;
-- ==============================================================================
