-- ==============================================================================
-- OUR LITTLE UNIVERSE — AUTOMATIC PARTNER MOMENTS SYNC (9652466818 <-> 7287868393)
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
