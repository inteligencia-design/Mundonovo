-- Portal sessions are separate from the existing contract approval flow.
-- Store only the SHA-256 digest of an opaque, randomly generated session token.
create table portal_v7_private.sessions (
  token_digest text primary key check (token_digest ~ '^[0-9a-f]{64}$'),
  issuer text not null check (issuer in ('contracts', 'pricing')),
  user_id uuid not null,
  auth_session_id uuid not null,
  expires_at timestamptz not null,
  revoked_at timestamptz
);
alter table portal_v7_private.sessions enable row level security;
grant select, insert, update, delete on portal_v7_private.sessions to service_role;

create table portal_v7_private.module_grants (
  issuer text not null check (issuer in ('contracts', 'pricing')),
  user_id uuid not null,
  module_name text not null,
  primary key (issuer, user_id, module_name)
);
alter table portal_v7_private.module_grants enable row level security;
grant select, insert, update, delete on portal_v7_private.module_grants to service_role;

-- The caller must separately verify that the issuer still recognizes the
-- upstream session and its MFA level before delivering protected content.
create function public.portal_v7_authorize_module(p_digest text, p_module text)
returns table(issuer text, user_id uuid, auth_session_id uuid)
language sql stable security invoker set search_path = ''
as $$
  select s.issuer, s.user_id, s.auth_session_id
  from portal_v7_private.sessions s
  join portal_v7_private.module_grants g
    on g.issuer = s.issuer and g.user_id = s.user_id
  where s.token_digest = p_digest
    and g.module_name = p_module
    and s.revoked_at is null
    and s.expires_at > statement_timestamp();
$$;

create function public.portal_v7_revoke_session(p_digest text)
returns void language sql security invoker set search_path = ''
as $$
  update portal_v7_private.sessions
  set revoked_at = statement_timestamp()
  where token_digest = p_digest and revoked_at is null;
$$;

revoke all on function public.portal_v7_authorize_module(text, text) from public, anon, authenticated;
revoke all on function public.portal_v7_revoke_session(text) from public, anon, authenticated;
grant execute on function public.portal_v7_authorize_module(text, text) to service_role;
grant execute on function public.portal_v7_revoke_session(text) to service_role;
