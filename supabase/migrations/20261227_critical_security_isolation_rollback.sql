-- ==============================================================================
-- ROLLBACK FOR 20261227_critical_security_isolation.sql
-- WARNING: Rolling back RLS policies re-opens table access. Only use in emergency.
-- Backup tables (_backup_20261227_*) are preserved for data recovery.
-- ==============================================================================

drop trigger if exists on_auth_user_created on auth.users;
drop function if exists public.handle_new_auth_user();
drop function if exists public.disconnect_partnership(uuid);
drop function if exists public.accept_partner_invitation(text);
drop function if exists public.create_partner_invitation(text, text);

drop table if exists public.offline_sync_records cascade;
drop table if exists public.uploaded_media cascade;
drop table if exists public.user_settings cascade;
drop table if exists public.partnerships cascade;
drop table if exists public.profiles cascade;

-- Note: Restore rows from _backup_20261227_* if ever needed:
-- truncate public.memories cascade;
-- insert into public.memories select * from public._backup_20261227_memories;
