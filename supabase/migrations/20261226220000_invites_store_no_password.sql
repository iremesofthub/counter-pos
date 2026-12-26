-- Invites are a link only: nobody sets or stores a password for someone else.
-- The "auto-login" leftovers kept a password as plain text and could be called
-- without signing in. They also made create_invite ambiguous for the app.

drop function if exists public.create_invite(uuid, public.member_role, text, text);
drop function if exists public.invite_credentials(text);
drop function if exists public.signin_with_invite(text, text);
drop function if exists public.change_invite_password(text);

alter table public.invitations
  drop column if exists invite_email,
  drop column if exists password_hash;

revoke all on function public.create_invite(uuid, public.member_role) from public, anon;
grant execute on function public.create_invite(uuid, public.member_role) to authenticated;
