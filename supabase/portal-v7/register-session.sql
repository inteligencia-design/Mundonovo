create or replace function public.portal_v7_register_session(
  p_digest text, p_issuer text, p_user_id uuid, p_auth_session_id uuid
)
returns boolean
language sql security invoker set search_path = ''
as $$
  with registered as (
    insert into portal_v7_private.sessions
      (token_digest, issuer, user_id, auth_session_id, expires_at)
    select p_digest, p_issuer, p_user_id, p_auth_session_id,
           statement_timestamp() + interval '720 hours'
    where exists (
      select 1 from portal_v7_private.module_grants
      where issuer = p_issuer and user_id = p_user_id and module_name = 'portal'
    )
    returning 1
  )
  select exists(select 1 from registered);
$$;
revoke all on function public.portal_v7_register_session(text,text,uuid,uuid) from public, anon, authenticated;
grant execute on function public.portal_v7_register_session(text,text,uuid,uuid) to service_role;
