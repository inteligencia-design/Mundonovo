-- Install in each Auth issuer. Only the portal backend may call this check.
create function public.portal_v7_verify_issuer_session(p_user_id uuid, p_session_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.sessions s
    join auth.users u on u.id = s.user_id
    join auth.mfa_factors f on f.id = s.factor_id and f.user_id = s.user_id
    where s.id = p_session_id
      and s.user_id = p_user_id
      and s.aal = 'aal2'
      and f.status = 'verified'
      and f.factor_type = 'totp'
      and (s.not_after is null or s.not_after > statement_timestamp())
      and (u.banned_until is null or u.banned_until <= statement_timestamp())
      and u.deleted_at is null
  );
$$;
revoke all on function public.portal_v7_verify_issuer_session(uuid, uuid) from public, anon, authenticated;
grant execute on function public.portal_v7_verify_issuer_session(uuid, uuid) to service_role;
