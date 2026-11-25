-- ==============================================================================
-- OUR LITTLE UNIVERSE — CALL SIGNALING & REALTIME INDEXES MIGRATION
-- Migration Version: 20261027_call_signaling_and_indexes
-- Safe, Incremental, Idempotent — Preserves ALL existing data, tables & media.
-- ==============================================================================

-- 1. Create Call Sessions Table for Reliable Signaling & Session Recovery
create table if not exists public.call_sessions (
  id text primary key,
  space_id text not null references public.spaces(id) on delete cascade,
  caller_phone text not null,
  caller_name text not null default 'My Love',
  receiver_phone text not null,
  call_type text not null default 'voice', -- 'voice', 'video'
  status text not null default 'calling', -- 'calling', 'ringing', 'connected', 'ended', 'declined', 'missed'
  offer jsonb,
  answer jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Performance Indexes
create index if not exists idx_call_sessions_space_status on public.call_sessions(space_id, status);
create index if not exists idx_call_sessions_created_at on public.call_sessions(created_at desc);
create index if not exists idx_chat_messages_space_created_asc on public.chat_messages(space_id, created_at asc);

-- 3. Row Level Security (RLS)
alter table public.call_sessions enable row level security;
drop policy if exists "allow_all_call_sessions" on public.call_sessions;
create policy "allow_all_call_sessions" on public.call_sessions for all using (true) with check (true);

-- 4. Grant Permissions to App Roles
grant all on public.call_sessions to anon, authenticated, service_role;

-- 5. Add to Supabase Realtime Publication for Live Sync
do $$
begin
  alter publication supabase_realtime add table public.call_sessions;
exception when others then null;
end $$;
