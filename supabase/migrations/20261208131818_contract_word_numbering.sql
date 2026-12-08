create table public.mn_contract_word_numbers (
  owner_id uuid not null,
  request_id uuid not null,
  issue_year integer not null,
  product text not null,
  serial integer not null check (serial > 0),
  created_at timestamptz not null default now(),
  primary key (owner_id, request_id),
  unique (issue_year, product, serial)
);
alter table public.mn_contract_word_numbers enable row level security;
revoke all on public.mn_contract_word_numbers from public, anon, authenticated;

create function public.mn_contract_word_number(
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
  select * into assigned from public.mn_contract_word_numbers where owner_id=p_owner and request_id=p_request;
  if found then
    if assigned.issue_year<>p_year or assigned.product<>p_product then
      raise exception 'Os dados da série mudaram. Atualize o número do contrato';
    end if;
    next_serial := assigned.serial;
  else
    select greatest(
      coalesce((select max(serial) from public.mn_contract_word_numbers where issue_year=p_year and product=p_product),0),
      coalesce((select max((regexp_match(filename,'(?:^|[ _-])N[º° ._]*([0-9]{1,5})(?:[ _.-]|$)','i'))[1]::integer)
        from public.contract_archive where issue_year=p_year and product_family=p_product and filename ~* '^contrato'),0),
      case when p_year=2026 and p_product='PO' then 11 else 0 end
    ) + 1 into next_serial;
    if p_reserve then
      insert into public.mn_contract_word_numbers(owner_id,request_id,issue_year,product,serial)
      values (p_owner,p_request,p_year,p_product,next_serial);
    end if;
  end if;
  return lpad(next_serial::text,greatest(2,length(next_serial::text)),'0') || '-' || p_product || '/' || p_year;
end
$$;
revoke all on function public.mn_contract_word_number(uuid,uuid,integer,text,boolean) from public, anon, authenticated;
grant execute on function public.mn_contract_word_number(uuid,uuid,integer,text,boolean) to service_role;
grant select, insert on public.mn_contract_word_numbers to service_role;
