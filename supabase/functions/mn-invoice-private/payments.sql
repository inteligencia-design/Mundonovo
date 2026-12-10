create table public.mn_invoice_payments (
  sha256 text primary key check (sha256 ~ '^[0-9a-f]{64}$'),
  paid boolean not null,
  source text not null check (source in ('reconciliation','manual')),
  evidence_row integer check (evidence_row > 0),
  updated_at timestamptz not null default now()
);
alter table public.mn_invoice_payments enable row level security;
revoke all on public.mn_invoice_payments from public, anon, authenticated;
grant select,insert,update on public.mn_invoice_payments to service_role;

create function public.mn_set_invoice_payment(p_sha256 text,p_paid boolean,p_expected boolean)
returns boolean language plpgsql security invoker set search_path='' as $$
declare current_paid boolean;
begin
  perform pg_advisory_xact_lock(hashtextextended('mn_invoice_payment:'||p_sha256,0));
  select paid into current_paid from public.mn_invoice_payments where sha256=p_sha256;
  if coalesce(current_paid,false)=p_paid then return true; end if;
  if coalesce(current_paid,false) is distinct from p_expected then return false; end if;
  insert into public.mn_invoice_payments(sha256,paid,source)
    values(p_sha256,p_paid,'manual')
    on conflict(sha256) do update set paid=excluded.paid,source='manual',updated_at=now();
  return true;
end $$;
revoke all on function public.mn_set_invoice_payment(text,boolean,boolean) from public, anon, authenticated;
grant execute on function public.mn_set_invoice_payment(text,boolean,boolean) to service_role;