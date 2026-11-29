create table portal_v7_private.refinery_catalog (
  singleton boolean primary key default true check (singleton),
  payload jsonb not null check (jsonb_typeof(payload) = 'object')
);
alter table portal_v7_private.refinery_catalog enable row level security;
grant select on portal_v7_private.refinery_catalog to service_role;

create function public.portal_v7_read_refinery_catalog()
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select payload from portal_v7_private.refinery_catalog where singleton;
$$;
revoke all on function public.portal_v7_read_refinery_catalog() from public, anon, authenticated;
grant execute on function public.portal_v7_read_refinery_catalog() to service_role;
