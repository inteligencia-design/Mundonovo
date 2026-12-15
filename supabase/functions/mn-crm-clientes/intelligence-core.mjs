export const DEFAULT_RULES = {
  version: 1,
  leadScoring: { weights: { icp: 20, consumption: 20, intent: 25, window: 15, decisionMaker: 10, engagement: 10 }, thresholds: { hot: 80, warm: 50, completeness: 60 } },
  icp: { weights: { segment: 20, portfolio: 30, logistics: 15, operational: 20, technical: 15 }, thresholds: { a: 80, b: 60, c: 40, completeness: 60 } },
  rfm: { frequency: [1, 2, 4, 8], monetary: [10000, 50000, 200000, 1000000], minimumPurchases: 3 },
  lifecycle: { riskPercent: 125, inactivePercent: 200, minimumIntervals: 2 },
  kam: { weights: { financial: 30, profitability: 25, recurrence: 20, strategic: 15, expansion: 10 }, thresholds: { s: 85, a: 70, b: 45, completeness: 60 } },
  priority: { urgentDays: 7 },
  stageProbabilities: { 'Primeira conversa': 10, 'Diagnóstico SPIN': 25, 'Solução validada': 45, 'Proposta': 60, 'Negociação': 80, Ganha: 100, Perdida: 0 },
  accountFreshnessDays: 365,
};

const validLevel = value => Number.isInteger(value) && [0, 25, 50, 75, 100].includes(value);
const hasText = value => typeof value === 'string' && value.trim().length > 0;
const evidenceCounts = (factor,key) => key!=='intent'&&key!=='window' || ['customer_statement','rfq','purchase_order','customer_commitment'].includes(factor?.evidence_kind);
const daysBetween = (from, to) => Math.max(0, Math.floor((new Date(to) - new Date(from)) / 86400000));
const median = values => { const a=[...values].sort((x,y)=>x-y); return a.length ? (a.length%2 ? a[(a.length-1)/2] : (a[a.length/2-1]+a[a.length/2])/2) : null; };

export function scoreFactors(factors, weights, rules, kind='leadScoring') {
  const evaluated=Object.entries(weights).reduce((sum,[key,weight])=>sum+(validLevel(factors?.[key]?.level)&&hasText(factors[key].evidence)&&evidenceCounts(factors[key],key)?weight:0),0);
  const score=Object.entries(weights).reduce((sum,[key,weight])=>sum+weight*(validLevel(factors?.[key]?.level)&&hasText(factors[key].evidence)&&evidenceCounts(factors[key],key)?factors[key].level/100:0),0);
  const completion=Object.values(weights).reduce((a,b)=>a+b,0) ? Math.round(100*evaluated/Object.values(weights).reduce((a,b)=>a+b,0)) : 0;
  const t=rules[kind].thresholds;
  return {score:Math.round(score),completion,classification:completion<t.completeness?'unknown':score>=t.hot?'top':score>=t.warm?'middle':'low'};
}

export function leadScore(factors, rules=DEFAULT_RULES) {
  const result=scoreFactors(factors,rules.leadScoring.weights,rules,'leadScoring');
  const intent=validLevel(factors?.intent?.level)&&hasText(factors.intent.evidence)&&factors.intent.level>0&&evidenceCounts(factors.intent,'intent');
  const window=validLevel(factors?.window?.level)&&hasText(factors.window.evidence)&&factors.window.level>0&&evidenceCounts(factors.window,'window');
  if(result.classification==='top'&&(!intent||!window))result.classification='middle';
  return result;
}

export function icpScore(criteria, rules=DEFAULT_RULES) {
  const r=scoreFactors(criteria,rules.icp.weights,rules,'icp');
  const t=rules.icp.thresholds;
  return {...r,classification:r.completion<t.completeness?'unknown':r.score>=t.a?'A':r.score>=t.b?'B':r.score>=t.c?'C':'D'};
}

export function bantSummary(bant={}) {
  const dimensions=['budget','authority','need','timing'];
  const valid=new Set(['unknown','not_identified','partial','confirmed']);
  const confirmed=dimensions.filter(k=>bant[k]?.status==='confirmed').length;
  const unknown=dimensions.filter(k=>!valid.has(bant[k]?.status)||bant[k].status==='unknown').length;
  return {level:confirmed,unknown,confirmed,dimensions};
}

export function purchaseMetrics(purchases=[], expectedCycleDays=null, today=new Date()) {
  const executed=purchases.filter(p=>p.status==='executed'&&p.executed_at&&!['contract_archive','proposal','quote'].includes(p.source))
    .sort((a,b)=>String(a.executed_at).localeCompare(String(b.executed_at)));
  if(executed.length<1)return {available:false,rfm:null,segment:'indisponível',cycleDays:expectedCycleDays,recencyDays:null,frequency:0,monetary:0,executedCount:0,monetaryComplete:false};
  const last=executed[executed.length-1];
  const intervals=executed.slice(1).map((p,i)=>daysBetween(executed[i].executed_at,p.executed_at)).filter(n=>n>0);
  const cycle=Number(expectedCycleDays)|| (intervals.length>=DEFAULT_RULES.lifecycle.minimumIntervals?median(intervals):null);
  const recencyDays=daysBetween(last.executed_at,today);
  const since12m=new Date(today);since12m.setDate(since12m.getDate()-365);
  const last12=executed.filter(p=>new Date(p.executed_at)>=since12m);
  const monetaryComplete=last12.every(p=>Number.isFinite(Number(p.net_amount))&&Number(p.net_amount)>=0);
  const monetary=last12.reduce((sum,p)=>sum+(Number.isFinite(Number(p.net_amount))?Number(p.net_amount):0),0);
  return {available:Boolean(cycle&&executed.length>=DEFAULT_RULES.rfm.minimumPurchases&&monetaryComplete),monetaryComplete,rfm:null,segment:'indisponível',cycleDays:cycle,recencyDays,frequency:last12.length,monetary,lastPurchase:last.executed_at,executedCount:executed.length,intervals};
}

export function classifyRfm(metrics,rules=DEFAULT_RULES) {
  if(!metrics.available||!metrics.cycleDays)return {code:null,segment:'indisponível',r:null,f:null,m:null};
  const ratio=metrics.recencyDays/metrics.cycleDays;
  const r=ratio<=.75?5:ratio<=1?4:ratio<=1.25?3:ratio<=1.5?2:1;
  const f=1+rules.rfm.frequency.filter(n=>metrics.frequency>n).length;
  const m=1+rules.rfm.monetary.filter(n=>metrics.monetary>n).length;
  let segment='Promissores';
  if(r>=4&&f>=4&&m>=4)segment='Campeões';
  else if(f>=4)segment='Fiéis';
  else if(m>=4)segment='Alto valor';
  else if(r<=2&&f>=3)segment=r===1?'Perdidos para recuperação':'Em risco';
  else if(r===1)segment='Adormecidos';
  return {code:`R${r}-F${f}-M${m}`,segment,r,f,m};
}

export function lifecycleStage({account={},purchases=[],activities=[],qualified=false,expectedCycleDays=null,events=[],today=new Date()}) {
  if(['L4','L5','L7'].includes(account.lifecycle_override)&&hasText(account.lifecycle_override_reason))return {stage:account.lifecycle_override,reason:account.lifecycle_override_reason,automatic:false};
  const m=purchaseMetrics(purchases,expectedCycleDays,today);
  if(m.executedCount){
    const wasInactive=events.some(e=>e.to_stage==='L5'||e.to_stage==='L7');
    if(wasInactive&&m.lastPurchase&&events.some(e=>e.to_stage==='L5'&&new Date(m.lastPurchase)>new Date(e.created_at)))return {stage:'L6',reason:'Compra efetivada após período de inatividade',automatic:true,...m};
    if(m.cycleDays&&m.recencyDays>m.cycleDays*DEFAULT_RULES.lifecycle.inactivePercent/100)return {stage:'L5',reason:'Última compra ultrapassou 200% do ciclo esperado',automatic:true,...m};
    if(m.cycleDays&&m.recencyDays>m.cycleDays*DEFAULT_RULES.lifecycle.riskPercent/100)return {stage:'L4',reason:'Última compra ultrapassou 125% do ciclo esperado',automatic:true,...m};
    return {stage:'L3',reason:'Compra efetivada dentro do ciclo esperado',automatic:true,...m};
  }
  if(qualified)return {stage:'L2',reason:'Perfil compatível com necessidade documentada',automatic:true,...m};
  if(activities.length||account.first_contact_at)return {stage:'L1',reason:'Relacionamento comercial iniciado',automatic:true,...m};
  return {stage:'L0',reason:'Empresa identificada sem relacionamento comercial estabelecido',automatic:true,...m};
}

export function kamScore(factors,override=null,rules=DEFAULT_RULES) {
  const computed=scoreFactors(factors,rules.kam.weights,rules,'kam');
  const t=rules.kam.thresholds;
  const automatic=computed.completion<t.completeness?'U':computed.score>=t.s?'S':computed.score>=t.a?'A':computed.score>=t.b?'B':'C';
  return {score:computed.score,completion:computed.completion,automatic,classification:override?.justification&&['S','A','B','C','U'].includes(override.value)?override.value:automatic,override:override?.justification?override:null};
}

export function priority({temperature='unknown',intentConfirmed=false,needConfirmed=false,windowDays=null,urgent=false,lifecycle='',recovery=false,disqualified=false,contactRestricted=false,hasNextAction=false,leadEvidence=false},rules=DEFAULT_RULES) {
  if(disqualified||contactRestricted)return {value:null,label:'Fora da fila',reason:disqualified?'Empresa desqualificada':'Restrição de contato'};
  if(urgent&&needConfirmed&&Number(windowDays)<=rules.priority.urgentDays)return {value:'P1',label:'Prioridade imediata',reason:'Necessidade confirmada e janela até 7 dias'};
  if(temperature==='hot'&&intentConfirmed&&windowDays!=null)return {value:'P2',label:'Alta prioridade',reason:'Lead quente com necessidade e janela identificadas'};
  if(temperature==='warm'||lifecycle==='L2')return {value:'P3',label:'Desenvolvimento',reason:'Qualificação em andamento'};
  if(recovery||['L4','L5'].includes(lifecycle)||temperature==='cold')return {value:'P4',label:'Nutrição e recuperação',reason:'Nutrição ou reativação sem urgência confirmada'};
  return {value:'P5',label:'Mapeamento',reason:leadEvidence?'Informações insuficientes':'Prospect ainda sem relacionamento'};
}

export function accountCompleteness(account={},contacts=[],products=[]) {
  const fields=['cnpj','address','municipality','state','website','segment','activity_description','commercial_status','phones','emails','origin_category','internal_owner'];
  const filled=fields.filter(k=>hasText(account[k])).length+(contacts.length?1:0)+(products.length?1:0);
  const total=fields.length+2;
  return {score:Math.round(100*filled/total),filled,total,missing:fields.filter(k=>!hasText(account[k]))};
}

export function duplicateKeyCandidates(accounts=[]) {
  const normalize=s=>String(s||'').replace(/\D/g,'');
  const domains=s=>{if(typeof s!=='string'||!s.trim())return '';try{return new URL(/^https?:/i.test(s)?s:`https://${s}`).hostname.toLowerCase().replace(/^www\./,'')}catch{return ''}};
  const keys=new Map();
  for(const a of accounts){for(const [kind,value] of [['cnpj',normalize(a.cnpj)],['domain',domains(a.website)],['domain',domains(a.emails?.split(/[;, ]/)[0]?.split('@')[1]||'')]])if(value&&value.length>3){const k=`${kind}:${value}`;if(!keys.has(k))keys.set(k,[]);keys.get(k).push(a.company_id)}}
  return [...keys.entries()].filter(([,ids])=>new Set(ids).size>1).map(([key,ids])=>({key,companyIds:[...new Set(ids)]}));
}

export function accountRecommendations({accounts=[],opportunities=[],today=new Date()}) {
  const recs=[];
  for(const a of accounts){
    const items=opportunities.filter(o=>o.company_id===a.company_id);
    if(a.lifecycle_stage==='L4'||a.lifecycle_stage==='L5')recs.push({company_id:a.company_id,opportunity_id:null,kind:'winback',priority:a.priority?.value||'P4',evidence:a.lifecycle_reason,action:'Revisar o motivo da queda de relacionamento e definir uma abordagem de recuperação.',due:null});
    for(const o of items){
      const d=o.details||o;
      if(d.due&&d.due<new Date(today).toISOString().slice(0,10))recs.push({company_id:a.company_id,opportunity_id:o.id,kind:'overdue',priority:a.priority?.value||'P3',evidence:`Ação vencida em ${d.due}`,action:d.next||'Registrar a próxima ação.',due:d.due});
      else if(!d.next||!d.due)recs.push({company_id:a.company_id,opportunity_id:o.id,kind:'missing_next_action',priority:a.priority?.value||'P3',evidence:'Oportunidade sem próxima ação datada',action:'Definir compromisso, responsável e prazo.',due:null});
      if(d.stage==='Proposta'&&d.forecast&&daysBetween(d.forecast,today)>14)recs.push({company_id:a.company_id,opportunity_id:o.id,kind:'proposal_followup',priority:a.priority?.value||'P3',evidence:'Proposta sem atualização há mais de 14 dias',action:'Confirmar recebimento, dúvidas e decisão do cliente.',due:null});
    }
  }
  return recs;
}
