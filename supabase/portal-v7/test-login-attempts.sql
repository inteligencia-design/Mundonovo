-- Run after loading login-attempts.sql in a disposable database.
-- The transaction rolls back its test fixtures.
begin;
set local role service_role;
do $$
declare
  subject_key text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  held record;
  probe record;
  attempt integer;
begin
  for attempt in 1..5 loop
    select * into held from public.portal_v7_reserve_login(subject_key);
    if held.status <> 'reserved' or held.remaining <> 5 - attempt then raise exception 'reservation %', attempt; end if;
    select * into probe from public.portal_v7_reserve_login(subject_key);
    if probe.status <> (case when attempt = 5 then 'blocked' else 'busy' end) then raise exception 'in-flight guard'; end if;
    if not public.portal_v7_finish_login(subject_key, held.reservation, false) then raise exception 'finish'; end if;
  end loop;
  select * into probe from public.portal_v7_reserve_login(subject_key);
  if probe.status <> 'blocked' or probe.retry_at not between now() + interval '4 minutes 59 seconds' and clock_timestamp() + interval '5 minutes' then raise exception 'lock duration'; end if;
  if public.portal_v7_finish_login(subject_key, held.reservation, true) then raise exception 'stale reservation'; end if;
  update portal_v7_private.login_attempts set locked_until = now() - interval '1 second' where subject = subject_key;
  select * into held from public.portal_v7_reserve_login(subject_key);
  if held.remaining <> 4 then raise exception 'expired lock'; end if;
  if not public.portal_v7_finish_login(subject_key, held.reservation, true) then raise exception 'success'; end if;
  select * into held from public.portal_v7_reserve_login(subject_key);
  if held.remaining <> 4 then raise exception 'counter reset'; end if;
end
$$;
reset role;
select has_function_privilege('anon', 'public.portal_v7_reserve_login(text)', 'EXECUTE') as anon_can_call,
       has_function_privilege('authenticated', 'public.portal_v7_finish_login(text, uuid, boolean)', 'EXECUTE') as user_can_call;
rollback;
