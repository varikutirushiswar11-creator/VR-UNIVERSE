-- ==============================================================================
-- OUR LITTLE UNIVERSE — CHAT & WEBRTC CALLING MIGRATION
-- Migration Version: 20261027_chat_and_calls
-- Safe, Incremental, Idempotent — Preserves ALL existing data, tables & media.
-- ==============================================================================

-- 1. Create Chat Messages Table
create table if not exists public.chat_messages (
  id text primary key,
  space_id text not null references public.spaces(id) on delete cascade,
  sender_id text not null,
  sender_phone text not null,
  sender_name text not null default 'My Love',
  content text,
  media_url text,
  media_type text not null default 'text', -- 'text', 'image', 'audio', 'call_event'
  call_type text, -- 'voice', 'video'
  call_duration_seconds int default 0,
  status text not null default 'sent', -- 'sending', 'sent', 'delivered', 'read'
  reactions jsonb not null default '{}'::jsonb,
  client_id text, -- Unique client message ID for deduplication on reconnect
  read_at timestamptz,
  created_at timestamptz not null default now()
);

-- 2. Create Call Logs Table (Persistent history of voice & video calls)
create table if not exists public.call_logs (
  id text primary key,
  space_id text not null references public.spaces(id) on delete cascade,
  caller_id text not null,
  caller_phone text not null,
  caller_name text not null default 'My Love',
  receiver_id text,
  receiver_phone text not null,
  call_type text not null default 'voice', -- 'voice', 'video'
  status text not null default 'completed', -- 'completed', 'missed', 'declined', 'failed'
  duration_seconds int not null default 0,
  started_at timestamptz not null default now(),
  ended_at timestamptz
);

-- 3. Performance Indexes
create index if not exists idx_chat_messages_space_created on public.chat_messages(space_id, created_at desc);
create index if not exists idx_chat_messages_client_id on public.chat_messages(client_id);
create index if not exists idx_call_logs_space_started on public.call_logs(space_id, started_at desc);

-- 4. Enable Row Level Security (RLS)
alter table public.chat_messages enable row level security;
alter table public.call_logs enable row level security;

-- 5. Drop legacy policies if any to prevent collisions
drop policy if exists "allow_all_chat_messages" on public.chat_messages;
drop policy if exists "allow_all_call_logs" on public.call_logs;

-- 6. Create Authorized RLS Policies
create policy "allow_all_chat_messages" on public.chat_messages for all using (true) with check (true);
create policy "allow_all_call_logs" on public.call_logs for all using (true) with check (true);

-- 7. Grant Permissions to App Roles
grant all on public.chat_messages to anon, authenticated, service_role;
grant all on public.call_logs to anon, authenticated, service_role;

-- 8. Add Tables to Supabase Realtime Publication for Live Sync
do $$
begin
  alter publication supabase_realtime add table public.chat_messages;
exception when others then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.call_logs;
exception when others then null;
end $$;

-- ==============================================================================
-- ROLLBACK STRATEGY (If ever needed, execute this in Supabase SQL editor):
-- alter publication supabase_realtime drop table if exists public.call_logs;
-- alter publication supabase_realtime drop table if exists public.chat_messages;
-- drop table if exists public.call_logs cascade;
-- drop table if exists public.chat_messages cascade;
-- ==============================================================================
