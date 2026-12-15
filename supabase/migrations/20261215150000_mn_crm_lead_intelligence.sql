alter table public.mn_crm_accounts
  add column if not exists intelligence jsonb not null default '{}'::jsonb;

alter table public.mn_crm_accounts
  add constraint mn_crm_accounts_intelligence_object_check
  check (jsonb_typeof(intelligence) = 'object'::text);

create table if not exists public.mn_crm_account_intelligence_records (
  id uuid primary key default gen_random_uuid(),
  company_id bigint not null references public.mn_pipeline_homologacao_companies(id) on delete cascade,
  opportunity_id uuid references public.mn_crm_opportunities(id) on delete set null,
  record_type text not null check (record_type in ('contact','product_interest','purchase','interaction','action','recovery','buying_cycle')),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'::text and octet_length(payload::text) <= 32768),
  evidence_source text,
  source_quality text not null default 'not_reported' check (source_quality in ('confirmed','estimated','self_declared','public_source','stale','not_reported')),
  observed_at timestamptz not null default now(),
  next_review_at timestamptz,
  idempotency_key text,
  created_by uuid references auth.users(id),
  updated_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  check (idempotency_key is null or length(idempotency_key) between 8 and 180),
  check (record_type <> 'purchase' or (payload ? 'status' and payload->>'status' in ('executed','cancelled'))),
  check (record_type <> 'purchase' or payload->>'status' <> 'executed' or (nullif(btrim(payload->>'evidence'), '') is not null and nullif(payload->>'executed_at', '') is not null))
);

create unique index if not exists mn_crm_account_records_idempotency_idx
  on public.mn_crm_account_intelligence_records(company_id, record_type, idempotency_key)
  where idempotency_key is not null;
create unique index if not exists mn_crm_account_records_purchase_external_idx
  on public.mn_crm_account_intelligence_records(company_id, (payload->>'external_reference'))
  where record_type = 'purchase' and archived_at is null and nullif(payload->>'external_reference','') is not null;
create index if not exists mn_crm_account_records_account_type_idx
  on public.mn_crm_account_intelligence_records(company_id, record_type, observed_at desc)
  where archived_at is null;
create index if not exists mn_crm_account_records_opportunity_idx
  on public.mn_crm_account_intelligence_records(opportunity_id, record_type)
  where opportunity_id is not null and archived_at is null;

alter table public.mn_crm_account_intelligence_records enable row level security;
revoke all on public.mn_crm_account_intelligence_records from public, anon, authenticated;
grant select, insert, update, delete on public.mn_crm_account_intelligence_records to service_role;

create table if not exists public.mn_crm_opportunity_intelligence (
  opportunity_id uuid primary key references public.mn_crm_opportunities(id) on delete cascade,
  factors jsonb not null default '{}'::jsonb check (jsonb_typeof(factors) = 'object'::text),
  bant jsonb not null default '{}'::jsonb check (jsonb_typeof(bant) = 'object'::text),
  spin jsonb not null default '{}'::jsonb check (jsonb_typeof(spin) = 'object'::text),
  score smallint not null default 0 check (score between 0 and 100),
  completeness smallint not null default 0 check (completeness between 0 and 100),
  temperature text not null default 'unknown' check (temperature in ('hot','warm','cold','unknown')),
  priority text check (priority is null or priority in ('P1','P2','P3','P4','P5')),
  priority_reason text,
  version integer not null default 1 check (version > 0),
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);
alter table public.mn_crm_opportunity_intelligence enable row level security;
revoke all on public.mn_crm_opportunity_intelligence from public, anon, authenticated;
grant select, insert, update, delete on public.mn_crm_opportunity_intelligence to service_role;

create table if not exists public.mn_crm_lifecycle_events (
  id uuid primary key default gen_random_uuid(),
  company_id bigint not null references public.mn_pipeline_homologacao_companies(id) on delete cascade,
  from_stage text check (from_stage is null or from_stage in ('L0','L1','L2','L3','L4','L5','L6','L7')),
  to_stage text not null check (to_stage in ('L0','L1','L2','L3','L4','L5','L6','L7')),
  reason text not null check (length(btrim(reason)) between 1 and 1000),
  source text not null default 'manual' check (source in ('manual','purchase','rule','import')),
  idempotency_key text unique,
  changed_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists mn_crm_lifecycle_events_company_time_idx
  on public.mn_crm_lifecycle_events(company_id,created_at desc);
alter table public.mn_crm_lifecycle_events enable row level security;
revoke all on public.mn_crm_lifecycle_events from public, anon, authenticated;
grant select, insert on public.mn_crm_lifecycle_events to service_role;

create table if not exists public.mn_crm_intelligence_rules (
  version integer primary key check (version > 0),
  rules jsonb not null check (jsonb_typeof(rules) = 'object'::text and octet_length(rules::text) <= 64000),
  is_active boolean not null default false,
  note text not null default '',
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create unique index if not exists mn_crm_intelligence_one_active_rules_idx
  on public.mn_crm_intelligence_rules(is_active) where is_active;
alter table public.mn_crm_intelligence_rules enable row level security;
revoke all on public.mn_crm_intelligence_rules from public, anon, authenticated;
grant select, insert, update on public.mn_crm_intelligence_rules to service_role;

insert into public.mn_crm_intelligence_rules(version,rules,is_active,note)
values (1,
  '{"version":1,"leadScoring":{"weights":{"icp":20,"consumption":20,"intent":25,"window":15,"decisionMaker":10,"engagement":10},"thresholds":{"hot":80,"warm":50,"completeness":60}},"icp":{"weights":{"segment":20,"portfolio":30,"logistics":15,"operational":20,"technical":15},"thresholds":{"a":80,"b":60,"c":40,"completeness":60}},"rfm":{"frequency":[1,2,4,8],"monetary":[10000,50000,200000,1000000],"minimumPurchases":3},"lifecycle":{"riskPercent":125,"inactivePercent":200,"minimumIntervals":2},"kam":{"weights":{"financial":30,"profitability":25,"recurrence":20,"strategic":15,"expansion":10},"thresholds":{"s":85,"a":70,"b":45,"completeness":60}},"priority":{"urgentDays":7},"accountFreshnessDays":365}'::jsonb,
  true,'Configuração inicial alinhada à especificação Mundo Novo Lead Intelligence')
on conflict (version) do nothing;

create or replace view public.mn_crm_account_duplicate_candidates as
with keys as (
  select company_id,'cnpj'::text as key_type,regexp_replace(coalesce(source_cnpj, ''),'[^0-9]','','g') as key_value
  from public.mn_crm_accounts where nullif(source_cnpj,'') is not null
  union all
  select c.id,'cnpj',regexp_replace(coalesce(c.cnpj,''),'[^0-9]','','g')
  from public.mn_pipeline_homologacao_companies c
  where nullif(c.cnpj,'') is not null and not exists(select 1 from public.mn_crm_accounts a where a.company_id=c.id and nullif(a.source_cnpj,'') is not null)
  union all
  select a.company_id,'domain',lower(regexp_replace(regexp_replace(coalesce(a.website,''),'^https?://(www[.])?','','i'),'/.*$','','g'))
  from public.mn_crm_accounts a where nullif(a.website,'') is not null
), duplicates as (
  select key_type,key_value,array_agg(distinct company_id order by company_id) as company_ids,count(distinct company_id)::integer as company_count
  from keys where length(key_value)>3 group by key_type,key_value having count(distinct company_id)>1
)
select key_type,key_value,company_ids,company_count from duplicates;
revoke all on public.mn_crm_account_duplicate_candidates from public, anon, authenticated;
grant select on public.mn_crm_account_duplicate_candidates to service_role;
