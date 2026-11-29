-- Portal V7 only. The contract-auth tables and functions are independent.
create schema if not exists portal_v7_private;
revoke all on schema portal_v7_private from public, anon, authenticated;

create table portal_v7_private.login_attempts (
  subject text primary key,
  attempts smallint not null default 0 check (attempts between 0 and 5),
  ticket uuid,
  lease_until timestamptz,
  locked_until timestamptz
);
alter table portal_v7_private.login_attempts enable row level security;
grant usage on schema portal_v7_private to service_role;
grant select, insert, update, delete on portal_v7_private.login_attempts to service_role;

-- Use one server-derived HMAC key per account, including all aliases.
-- Call before checking credentials, and charge an abandoned attempt.
create function public.portal_v7_reserve_login(p_subject text)
returns table(status text, remaining integer, retry_at timestamptz, reservation uuid)
language plpgsql security invoker set search_path = ''
as $$
declare
  entry portal_v7_private.login_attempts%rowtype;
  current_timepoint timestamptz;
begin
  if p_subject is null or p_subject !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid subject';
  end if;

  insert into portal_v7_private.login_attempts(subject)
    values (p_subject) on conflict do nothing;

  select * into strict entry
    from portal_v7_private.login_attempts where subject = p_subject for update;
  current_timepoint := clock_timestamp();

  if entry.locked_until > current_timepoint then
    return query select 'blocked', 0, entry.locked_until, null::uuid;
    return;
  end if;

  if entry.lease_until > current_timepoint then
    return query select 'busy', 5 - entry.attempts, entry.lease_until, null::uuid;
    return;
  end if;

  update portal_v7_private.login_attempts
    set attempts = case when entry.locked_until is null then entry.attempts + 1 else 1 end,
        ticket = gen_random_uuid(),
        lease_until = current_timepoint + interval '45 seconds',
        locked_until = case when entry.attempts = 4 then current_timepoint + interval '5 minutes' end
    where subject = p_subject returning * into entry;

  return query select 'reserved', 5 - entry.attempts, entry.locked_until, entry.ticket;
end;
$$;

-- Report true only after password and TOTP have both succeeded.
-- A stale ticket cannot reset the count or authorize a session.
create function public.portal_v7_finish_login(p_subject text, p_ticket uuid, p_passed boolean)
returns boolean language plpgsql security invoker set search_path = ''
as $$
begin
  if p_passed is null then return false; end if;

  update portal_v7_private.login_attempts
     set attempts = case when p_passed then 0 else attempts end,
         locked_until = case
           when p_passed then null
           when attempts = 5 then clock_timestamp() + interval '5 minutes'
           else locked_until
         end,
         ticket = null,
         lease_until = null
   where subject = p_subject and ticket = p_ticket and lease_until > clock_timestamp();

  return found;
end;
$$;

revoke all on function public.portal_v7_reserve_login(text) from public, anon, authenticated;
revoke all on function public.portal_v7_finish_login(text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.portal_v7_reserve_login(text) to service_role;
grant execute on function public.portal_v7_finish_login(text, uuid, boolean) to service_role;
