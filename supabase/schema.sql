-- ==============================================================================
-- OUR LITTLE UNIVERSE - INSTAGRAM-LIKE CLOUD DATABASE & STORAGE SETUP
-- Run this complete script in Supabase Dashboard -> SQL Editor -> Run
-- ==============================================================================

-- 1. Create Users Table (for seamless cross-device phone + password login without SMS fees)
create table if not exists public.users (
  id text primary key,
  phone text not null unique,
  password text not null,
  invite_code text not null unique,
  created_at timestamptz not null default now()
);

-- 2. Create Spaces Table (Shared universes)
create table if not exists public.spaces (
  id text primary key,
  name text not null default 'Our Little Universe',
  owner_id text,
  owner_phone text,
  invite_code text not null unique,
  theme_key text not null default 'rose',
  favorite_memory_id text,
  created_at timestamptz not null default now()
);

-- 3. Create Space Members Table
create table if not exists public.space_members (
  space_id text not null references public.spaces(id) on delete cascade,
  user_id text not null,
  phone text,
  role text not null default 'member',
  joined_at timestamptz not null default now(),
  primary key (space_id, user_id)
);

-- 4. Create Chapters / Albums Table
create table if not exists public.albums (
  id text primary key,
  space_id text not null references public.spaces(id) on delete cascade,
  name text not null,
  icon text not null default '♡',
  description text not null default 'A chapter of your story',
  created_at timestamptz not null default now()
);

-- 5. Create Memories Table (All photos and videos with dates and chapters)
create table if not exists public.memories (
  id text primary key,
  space_id text not null references public.spaces(id) on delete cascade,
  album_id text,
  file_name text not null,
  title text,
  media_type text not null default 'image',
  mime_type text not null default 'image/jpeg',
  size_bytes bigint not null default 0,
  storage_path text not null,
  captured_at text,
  created_by text,
  created_at timestamptz not null default now()
);

-- 6. Setup Public Storage Bucket for High-Speed Photos & Videos
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'memories',
  'memories',
  true,
  262144000,
  array['image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif','video/mp4','video/quicktime','video/webm','video/3gpp','video/x-m4v']
)
on conflict (id) do update set public = true, file_size_limit = 262144000;

-- 7. Enable Row Level Security (RLS)
alter table public.users enable row level security;
alter table public.spaces enable row level security;
alter table public.space_members enable row level security;
alter table public.albums enable row level security;
alter table public.memories enable row level security;

-- 8. Drop existing policies if any to prevent duplication
drop policy if exists "allow_all_users" on public.users;
drop policy if exists "allow_all_spaces" on public.spaces;
drop policy if exists "allow_all_members" on public.space_members;
drop policy if exists "allow_all_albums" on public.albums;
drop policy if exists "allow_all_memories" on public.memories;

drop policy if exists "allow_all_storage_select" on storage.objects;
drop policy if exists "allow_all_storage_insert" on storage.objects;
drop policy if exists "allow_all_storage_update" on storage.objects;
drop policy if exists "allow_all_storage_delete" on storage.objects;

-- 9. Create universal RLS policies allowing client access via the app
create policy "allow_all_users" on public.users for all using (true) with check (true);
create policy "allow_all_spaces" on public.spaces for all using (true) with check (true);
create policy "allow_all_members" on public.space_members for all using (true) with check (true);
create policy "allow_all_albums" on public.albums for all using (true) with check (true);
create policy "allow_all_memories" on public.memories for all using (true) with check (true);

-- 10. Storage policies for memories bucket
create policy "allow_all_storage_select" on storage.objects for select using (bucket_id = 'memories');
create policy "allow_all_storage_insert" on storage.objects for insert with check (bucket_id = 'memories');
create policy "allow_all_storage_update" on storage.objects for update using (bucket_id = 'memories');
create policy "allow_all_storage_delete" on storage.objects for delete using (bucket_id = 'memories');

-- 11. Grant Table Permissions to anon and authenticated roles
grant all on public.users to anon, authenticated, service_role;
grant all on public.spaces to anon, authenticated, service_role;
grant all on public.space_members to anon, authenticated, service_role;
grant all on public.albums to anon, authenticated, service_role;
grant all on public.memories to anon, authenticated, service_role;
