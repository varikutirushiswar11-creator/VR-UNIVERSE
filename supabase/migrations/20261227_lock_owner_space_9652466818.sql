-- ==============================================================================
-- OUR LITTLE UNIVERSE — LOCK VERIFIED OWNER SPACE (9652466818) & FAST INDEXES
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
