-- Content placed here is reachable only through the V7 backend.
create table portal_v7_private.module_resources (
  module_name text not null,
  resource_name text not null,
  payload jsonb not null,
  primary key (module_name, resource_name)
);
alter table portal_v7_private.module_resources enable row level security;
revoke all on portal_v7_private.module_resources from public, anon, authenticated;
grant select on portal_v7_private.module_resources to service_role;

-- The Edge Function must also validate the upstream issuer and MFA.
create function public.portal_v7_read_module_resource(p_digest text, p_module text, p_resource text)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select r.payload
  from portal_v7_private.module_resources r
  where r.module_name = p_module
    and r.resource_name = p_resource
    and exists (select 1 from public.portal_v7_authorize_module(p_digest, r.module_name));
$$;
revoke all on function public.portal_v7_read_module_resource(text,text,text) from public, anon, authenticated;
grant execute on function public.portal_v7_read_module_resource(text,text,text) to service_role;
