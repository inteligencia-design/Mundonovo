alter table public.contract_parties add column if not exists state_registration text;

grant insert (name, cnpj, registration), update (registration)
  on public.mn_pipeline_homologacao_companies to service_role;

create or replace function public.mn_register_business_partner(
  p_cnpj text, p_name text, p_email text, p_address text, p_kind text, p_registration jsonb
) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  party public.contract_parties%rowtype;
  company public.mn_pipeline_homologacao_companies%rowtype;
  company_name text := p_name;
  suffix integer := 0;
begin
  if p_cnpj is null or p_cnpj !~ '^[A-Z0-9]{12}[0-9]{2}$'
    or nullif(btrim(p_name), '') is null or p_kind is null
    or p_kind not in ('customer', 'supplier', 'both') then
    raise exception 'Invalid business registration' using errcode = '22023';
  end if;

  insert into public.contract_parties (tax_id, legal_name, email, address, partner_kind, state_registration)
  values (p_cnpj, p_name, nullif(p_email, ''), nullif(p_address, ''), p_kind, nullif(p_registration->>'state_registration', ''))
  on conflict ((upper(regexp_replace(tax_id, '[^A-Za-z0-9]', '', 'g'))))
    where tax_id is not null and btrim(tax_id) <> ''
  do update set
    legal_name = excluded.legal_name,
    email = coalesce(excluded.email, contract_parties.email),
    address = coalesce(excluded.address, contract_parties.address),
    state_registration = coalesce(excluded.state_registration, contract_parties.state_registration),
    partner_kind = case
      when contract_parties.partner_kind = 'unclassified' then excluded.partner_kind
      when contract_parties.partner_kind = excluded.partner_kind then excluded.partner_kind
      else 'both' end
  returning * into party;

  -- Serialize display-name selection for branches with the same legal name.
  perform pg_advisory_xact_lock(994207, 1);
  update public.mn_pipeline_homologacao_companies
     set registration = registration || jsonb_strip_nulls(p_registration) ||
       jsonb_build_object('partner_kind', party.partner_kind,
         'document_status', coalesce(registration->>'document_status', 'pending'))
   where cnpj = p_cnpj
   returning * into company;

  if not found then
    while exists (select 1 from public.mn_pipeline_homologacao_companies
      where lower(btrim(name)) = lower(btrim(company_name))) loop
      suffix := suffix + 1;
      company_name := p_name || ' · ' || p_cnpj ||
        case when suffix > 1 then ' (' || suffix || ')' else '' end;
    end loop;
    insert into public.mn_pipeline_homologacao_companies (name, cnpj, registration)
    values (company_name, p_cnpj, jsonb_strip_nulls(p_registration) ||
      jsonb_build_object('partner_kind', party.partner_kind, 'document_status', 'pending'))
    returning * into company;
  end if;
  return jsonb_build_object('id', party.id, 'company_id', company.id, 'legal_name', party.legal_name,
    'tax_id', party.tax_id, 'email', party.email, 'address', party.address, 'state_registration', party.state_registration,
    'partner_kind', party.partner_kind, 'document_status', company.registration->>'document_status');
end;
$$;
revoke all on function public.mn_register_business_partner(text,text,text,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.mn_register_business_partner(text,text,text,text,text,jsonb) to service_role;

create or replace function public.mn_find_business_partner(p_cnpj text) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'legal_name', coalesce(p.legal_name, c.name),
    'email', p.email, 'address', p.address, 'state_registration', p.state_registration, 'partner_kind', p.partner_kind,
    'document_status', coalesce(c.registration->>'document_status', 'pending'))
  from (select p_cnpj as cnpj) lookup
  left join public.contract_parties p
    on upper(regexp_replace(p.tax_id, '[^A-Za-z0-9]', '', 'g')) = lookup.cnpj
    and p.tax_id is not null and btrim(p.tax_id) <> ''
  left join public.mn_pipeline_homologacao_companies c on c.cnpj = lookup.cnpj
  where p.id is not null or c.id is not null;
$$;
revoke all on function public.mn_find_business_partner(text) from public, anon, authenticated;
grant execute on function public.mn_find_business_partner(text) to service_role;