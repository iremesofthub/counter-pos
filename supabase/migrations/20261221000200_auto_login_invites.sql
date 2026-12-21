-- Auto-login invites: admin sets email and default password, users are logged in automatically.

-- Add email and password hash to invitations
alter table public.invitations
  add column invite_email text,
  add column password_hash text;

-- Update create_invite to accept email and password
create or replace function public.create_invite(
  target uuid, 
  invite_role public.member_role,
  invite_email_param text default null,
  invite_password text default null
)
returns text language plpgsql security definer set search_path = '' as $$
declare
  token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not private.manages(private.my_role(target), invite_role) then
    raise exception 'You cannot invite that role';
  end if;
  
  -- Validate email and password if provided
  if invite_email_param is not null and invite_email_param !~ '^[^@]+@[^@]+\.[^@]+$' then
    raise exception 'Invalid email address';
  end if;
  
  if invite_password is not null and length(invite_password) < 8 then
    raise exception 'Password must be at least 8 characters';
  end if;
  
  insert into public.invitations (business_id, role, token_hash, created_by, invite_email, password_hash)
  values (target, invite_role, private.token_hash(token), (select auth.uid()), invite_email_param, invite_password);
  
  return token;
end;
$$;

-- New function: get invite credentials for auto-login
create or replace function public.invite_credentials(token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  found jsonb;
begin
  select jsonb_build_object(
    'business', b.name,
    'role', i.role,
    'email', i.invite_email,
    'has_password', (i.password_hash is not null)
  ) into found
  from public.invitations i 
  join public.businesses b on b.id = i.business_id
  where i.token_hash = private.token_hash(token) 
    and i.used_at is null 
    and i.expires_at > now();
    
  if found is null then
    raise exception 'This invite link has been used or has expired';
  end if;
  
  return found;
end;
$$;

-- Function to sign in user with invite credentials
create or replace function public.signin_with_invite(token text, password text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  invite_rec public.invitations;
  user_email text;
begin
  -- Get invite details
  select * into invite_rec 
  from public.invitations 
  where token_hash = private.token_hash(token) 
    and used_at is null 
    and expires_at > now();
    
  if invite_rec.id is null then
    raise exception 'This invite link has been used or has expired';
  end if;
  
  if invite_rec.invite_email is null then
    raise exception 'This invite does not have email credentials';
  end if;
  
  user_email := invite_rec.invite_email;
  
  -- Note: Actual authentication happens client-side via Supabase Auth
  -- This function just validates the invite is still valid
  -- The client will use signInWithPassword with the email and password
  
  return jsonb_build_object(
    'email', user_email,
    'business_id', invite_rec.business_id,
    'role', invite_rec.role
  );
end;
$$;

-- Function to change password after first login
create or replace function public.change_invite_password(new_password text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  user_id uuid := (select auth.uid());
  membership_record public.memberships;
begin
  -- Verify user is signed in
  if user_id is null then
    raise exception 'Must be signed in to change password';
  end if;
  
  -- Verify user has a membership
  select * into membership_record
  from public.memberships
  where user_id = user_id
  limit 1;
  
  if membership_record.id is null then
    raise exception 'User is not a member of any business';
  end if;
  
  -- Validate new password
  if length(new_password) < 8 then
    raise exception 'Password must be at least 8 characters';
  end if;
  
  -- Note: Actual password change happens client-side via Supabase Auth
  -- This function is a placeholder for future server-side password updates
  -- The client will use supabase.auth.updateUser({ password: new_password })
  
  return;
end;
$$;

-- Grant execute permissions
grant execute on function public.invite_credentials to anon, authenticated;
grant execute on function public.signin_with_invite to anon, authenticated;
grant execute on function public.change_invite_password to authenticated;
