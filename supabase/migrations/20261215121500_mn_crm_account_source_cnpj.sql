alter table public.mn_crm_accounts
  add column if not exists source_cnpj text;

alter table public.mn_crm_accounts
  add constraint mn_crm_accounts_source_cnpj_check
  check (source_cnpj is null or source_cnpj ~ '^[A-Z0-9]{12}[0-9]{2}$');

create or replace view public.mn_crm_account_dashboard as
with contract_counts as (
  select lower(regexp_replace(btrim(buyer_label), '[^[:alnum:]]', '', 'g')) as buyer_key,
         count(*)::integer as contract_document_count,
         max(issue_year)::integer as latest_contract_year
  from public.contract_archive
  where nullif(btrim(buyer_label), '') is not null
  group by 1
)
select c.id as company_id,
       a.source_lead_id,
       coalesce(a.source_company_name, c.name) as source_company_name,
       c.name as company_name,
       coalesce(a.source_cnpj, c.cnpj) as cnpj,
       a.commercial_status,
       case
         when coalesce(cc.contract_document_count, 0) > 0 then 'Ativo'
         when a.commercial_status = 'Inativo' then 'Inativo'
         when a.commercial_status = 'A prospectar' then 'A prospectar'
         when a.commercial_status = 'A confirmar' then 'A confirmar'
         else 'Sem classificação'
       end as account_status,
       coalesce(cc.contract_document_count, 0) > 0 as has_contract,
       coalesce(cc.contract_document_count, 0) as contract_document_count,
       cc.latest_contract_year,
       a.funnel_stage,
       a.commercial_potential,
       a.segment,
       a.additional_segments,
       a.likely_application,
       a.palm_derivatives_status,
       a.purchase_size,
       a.state_registration,
       coalesce(a.address, nullif(concat_ws(', ', c.registration->>'logradouro', c.registration->>'numero',
         c.registration->>'complemento', c.registration->>'bairro', c.registration->>'municipio',
         c.registration->>'uf', c.registration->>'cep'), '')) as address,
       coalesce(a.postal_code, c.registration->>'cep') as postal_code,
       coalesce(a.municipality, c.registration->>'municipio') as municipality,
       coalesce(a.state, c.registration->>'uf') as state,
       coalesce(a.phones, c.registration->>'ddd_telefone_1') as phones,
       a.contacts,
       a.contact_area,
       a.emails,
       a.website,
       a.next_action,
       a.registration_pending,
       a.service_evidence,
       a.activity_description,
       a.financial_value,
       a.financial_value_nature,
       a.last_due_date,
       a.cross_match,
       a.source_lineage,
       a.public_registry_source,
       a.match_confidence,
       a.source_workbook,
       c.registration->>'nome_fantasia' as registered_trade_name,
       c.registration->>'descricao_situacao_cadastral' as registry_status
from public.mn_pipeline_homologacao_companies c
left join public.mn_crm_accounts a on a.company_id = c.id
left join contract_counts cc
  on cc.buyer_key = lower(regexp_replace(btrim(c.name), '[^[:alnum:]]', '', 'g'));

revoke all on public.mn_crm_account_dashboard from public, anon, authenticated;
grant select on public.mn_crm_account_dashboard to service_role;
