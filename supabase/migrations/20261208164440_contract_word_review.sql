create table public.mn_contract_word_review (
  id uuid primary key,
  owner_id uuid not null,
  request_id uuid not null,
  issue_year integer not null,
  product text not null check (product in ('PO','PKO','PKS','PS')),
  serial integer not null check (serial > 0),
  contract_number text not null,
  buyer_name text not null,
  issue_date date not null,
  template_name text not null,
  filename text not null,
  storage_path text not null unique,
  fingerprint text not null,
  warnings jsonb not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid,
  unique (owner_id, request_id)
);
create index mn_contract_word_review_owner_recent on public.mn_contract_word_review(owner_id, created_at desc);
create index mn_contract_word_review_recent on public.mn_contract_word_review(created_at desc);
create index mn_contract_word_review_rejected_series on public.mn_contract_word_review(issue_year, product, serial) where status='rejected';
alter table public.mn_contract_word_review enable row level security;
revoke all on public.mn_contract_word_review from public, anon, authenticated;
grant select, insert, update on public.mn_contract_word_review to service_role;
grant delete on public.mn_contract_word_numbers to service_role;

create function public.mn_contract_word_review_decide(p_actor uuid, p_id uuid, p_status text)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  review public.mn_contract_word_review%rowtype;
begin
  if p_status is null or p_status not in ('approved','rejected') then
    raise exception 'Decisão inválida';
  end if;
  select r.* into review from public.mn_contract_word_review r
    where r.id=p_id and exists (
      select 1 from public.contract_members m where m.user_id=p_actor and m.active
        and (r.owner_id=p_actor or m.role in ('admin','director'))
    );
  if not found then raise exception 'Minuta indisponível'; end if;
  perform pg_catalog.pg_advisory_xact_lock(620102, pg_catalog.hashtext(review.owner_id::text || review.request_id::text));
  perform pg_catalog.pg_advisory_xact_lock(620103, pg_catalog.hashtext(review.issue_year::text || review.product));
  select * into review from public.mn_contract_word_review where id=p_id for update;
  if review.status=p_status then return review.status; end if;
  if review.status<>'pending' then raise exception 'A minuta já foi revisada'; end if;
  if p_status='rejected' then
    delete from public.mn_contract_word_numbers
      where owner_id=review.owner_id and request_id=review.request_id
      and issue_year=review.issue_year and product=review.product and serial=review.serial;
    if not found then raise exception 'Reserva do número indisponível'; end if;
  end if;
  update public.mn_contract_word_review set status=p_status,reviewed_at=now(),reviewed_by=p_actor where id=p_id;
  return p_status;
end
$$;
revoke all on function public.mn_contract_word_review_decide(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.mn_contract_word_review_decide(uuid,uuid,text) to service_role;

create or replace function public.mn_contract_word_number(
  p_owner uuid, p_request uuid, p_year integer, p_product text, p_reserve boolean
) returns text
language plpgsql security invoker set search_path = ''
as $$
declare
  assigned public.mn_contract_word_numbers%rowtype;
  next_serial integer;
begin
  if p_owner is null or p_request is null or p_year is null or p_year not between 2026 and 2100
     or p_product is null or p_product not in ('PO','PKO','PKS','PS') then
    raise exception 'Dados inválidos para a numeração do contrato';
  end if;
  if p_reserve then
    perform pg_catalog.pg_advisory_xact_lock(620102, pg_catalog.hashtext(p_owner::text || p_request::text));
    perform pg_catalog.pg_advisory_xact_lock(620103, pg_catalog.hashtext(p_year::text || p_product));
  end if;
  if exists (select 1 from public.mn_contract_word_review where owner_id=p_owner and request_id=p_request and status='rejected') then
    raise exception 'A minuta foi reprovada. Gere uma nova minuta';
  end if;
  select * into assigned from public.mn_contract_word_numbers where owner_id=p_owner and request_id=p_request;
  if found then
    if assigned.issue_year<>p_year or assigned.product<>p_product then
      raise exception 'Os dados da série mudaram. Atualize o número do contrato';
    end if;
    next_serial := assigned.serial;
  else
    select min(r.serial) into next_serial
    from public.mn_contract_word_review r
    where r.issue_year=p_year and r.product=p_product and r.status='rejected'
      and not exists (select 1 from public.mn_contract_word_numbers n where n.issue_year=p_year and n.product=p_product and n.serial=r.serial)
      and not exists (
        select 1 from public.contract_archive a where a.issue_year=p_year and a.product_family=p_product and a.filename ~* '^contrato'
          and (regexp_match(a.filename,'(?:^|[ _-])N[º° ._]*([0-9]{1,5})(?:[ _.-]|$)','i'))[1]::integer=r.serial
      );
    if next_serial is null then
      select greatest(
        coalesce((select max(serial) from public.mn_contract_word_numbers where issue_year=p_year and product=p_product),0),
        coalesce((select max((regexp_match(filename,'(?:^|[ _-])N[º° ._]*([0-9]{1,5})(?:[ _.-]|$)','i'))[1]::integer)
          from public.contract_archive where issue_year=p_year and product_family=p_product and filename ~* '^contrato'),0),
        case when p_year=2026 and p_product='PO' then 11 else 0 end
      ) + 1 into next_serial;
    end if;
    if p_reserve then
      insert into public.mn_contract_word_numbers(owner_id,request_id,issue_year,product,serial)
      values (p_owner,p_request,p_year,p_product,next_serial);
    end if;
  end if;
  return lpad(next_serial::text,greatest(2,length(next_serial::text)),'0') || '-' || p_product || '/' || p_year;
end
$$;
