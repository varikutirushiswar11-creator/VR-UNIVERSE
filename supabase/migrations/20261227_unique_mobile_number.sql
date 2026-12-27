-- ==============================================================================
-- OUR LITTLE UNIVERSE — STRICT UNIQUE MOBILE NUMBER ENFORCEMENT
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
