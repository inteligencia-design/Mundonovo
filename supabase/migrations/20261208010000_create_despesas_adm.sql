create table public.mn_adm_expenses (
  owner_key text not null,
  id uuid not null,
  month date not null check (extract(day from month) = 1),
  supplier text not null default '' check (length(supplier) <= 160),
  cnpj text not null default '' check (length(cnpj) <= 20),
  issued date,
  total numeric(14,2) check (total >= 0),
  purpose text not null default '' check (length(purpose) <= 240),
  cost_center text not null default '' check (cost_center in ('','RH','Comercial','Controladoria','Financeiro','ADM Maringá','ADM Porto Velho')),
  responsible text not null default '' check (length(responsible) <= 120),
  access_key text not null default '' check (length(access_key) <= 64),
  attachment_name text,
  attachment_type text check (attachment_type in ('image/jpeg','image/png','image/webp','application/pdf')),
  attachment_data text check (length(attachment_data) <= 5592408),
  updated_at timestamptz not null default now(),
  primary key (owner_key, id)
);
create index mn_adm_expenses_month on public.mn_adm_expenses (owner_key, month, updated_at desc, id);
create table public.mn_adm_budgets (
  owner_key text not null,
  month date not null check (extract(day from month) = 1),
  cost_center text not null check (cost_center in ('','RH','Comercial','Controladoria','Financeiro','ADM Maringá','ADM Porto Velho')),
  amount numeric(14,2) not null check (amount >= 0),
  primary key (owner_key, month, cost_center)
);
alter table public.mn_adm_expenses enable row level security;
alter table public.mn_adm_budgets enable row level security;
revoke all on public.mn_adm_expenses, public.mn_adm_budgets from public, anon, authenticated;
grant select, insert, update on public.mn_adm_expenses, public.mn_adm_budgets to service_role;

create function public.mn_adm_monthly(p_owner text, p_month date, p_cnpj text default '')
returns table (cost_center text, total numeric, count bigint)
language sql stable security invoker set search_path = ''
as $$
  select d.cost_center, sum(d.total), count(*)
  from public.mn_adm_expenses d
  where d.owner_key = p_owner and d.month = p_month
    and (p_cnpj = '' or d.cnpj = p_cnpj)
  group by d.cost_center
$$;
revoke all on function public.mn_adm_monthly(text,date,text) from public, anon, authenticated;
grant execute on function public.mn_adm_monthly(text,date,text) to service_role;
