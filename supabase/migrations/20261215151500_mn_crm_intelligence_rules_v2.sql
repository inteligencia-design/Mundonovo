alter table public.mn_crm_accounts
  add column if not exists updated_by uuid references auth.users(id);

create table if not exists public.mn_crm_classification_events (
  id uuid primary key default gen_random_uuid(),
  company_id bigint not null references public.mn_pipeline_homologacao_companies(id) on delete cascade,
  opportunity_id uuid references public.mn_crm_opportunities(id) on delete set null,
  classification_type text not null check (classification_type in ('lead_score','temperature','icp','kam','lifecycle','rfm','priority','origin','rule_version')),
  before_value jsonb,
  after_value jsonb not null,
  reason text not null check (length(btrim(reason)) between 1 and 1000),
  source text not null default 'user' check (source in ('user','rule','purchase','activity','import')),
  changed_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists mn_crm_classification_events_company_time_idx
  on public.mn_crm_classification_events(company_id,created_at desc);
create index if not exists mn_crm_classification_events_opportunity_time_idx
  on public.mn_crm_classification_events(opportunity_id,created_at desc)
  where opportunity_id is not null;
alter table public.mn_crm_classification_events enable row level security;
revoke all on public.mn_crm_classification_events from public,anon,authenticated;
grant select,insert on public.mn_crm_classification_events to service_role;

update public.mn_crm_intelligence_rules set is_active=false where is_active;
insert into public.mn_crm_intelligence_rules(version,rules,is_active,note)
values (2,
  '{"version":2,"leadScoring":{"weights":{"icp":20,"consumption":20,"intent":25,"window":15,"decisionMaker":10,"engagement":10},"thresholds":{"hot":80,"warm":50,"completeness":60},"evidenceKinds":{"intent":["customer_statement","rfq","purchase_order","customer_commitment"],"window":["customer_statement","rfq","purchase_order","customer_commitment"]}},"icp":{"weights":{"segment":20,"portfolio":30,"logistics":15,"operational":20,"technical":15},"thresholds":{"a":80,"b":60,"c":40,"completeness":60}},"bant":{"statuses":["unknown","not_identified","partial","confirmed"]},"lifecycle":{"stages":["L0","L1","L2","L3","L4","L5","L6","L7"],"riskPercent":125,"inactivePercent":200,"minimumIntervals":2},"rfm":{"frequency":[1,2,4,8],"monetary":[10000,50000,200000,1000000],"minimumPurchases":3,"segments":["Campeões","Fiéis","Alto valor","Promissores","Em risco","Adormecidos","Perdidos para recuperação"]},"kam":{"weights":{"financial":30,"profitability":25,"recurrence":20,"strategic":15,"expansion":10},"thresholds":{"s":85,"a":70,"b":45,"completeness":60}},"priority":{"urgentDays":7,"levels":["P1","P2","P3","P4","P5"]},"stageProbabilities":{"Primeira conversa":10,"Diagnóstico SPIN":25,"Solução validada":45,"Proposta":60,"Negociação":80,"Ganha":100,"Perdida":0},"originCategories":["active_outbound","reactive_inbound","referral","existing_relationship","unknown"],"originChannels":["phone","email","whatsapp","linkedin","website","trade_fair","sales_visit","partner","market_research","other"],"inactivityReasons":["price","competitor","quality","logistics","payment_terms","no_demand","competitor_contract","no_follow_up","unknown","other"],"recoveryStages":["inactive_identified","loss_diagnosis","recovery_approach","interest_recovered","recovery_proposal","purchase_effected","closed_unsuccessful"],"accountFreshnessDays":365}'::jsonb,
  true,'Versão inicial de regras configuráveis, com thresholds alinhados ao Lead Intelligence')
on conflict (version) do nothing;
