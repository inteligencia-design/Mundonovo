import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { DEFAULT_RULES, leadScore, icpScore, bantSummary, purchaseMetrics, classifyRfm, lifecycleStage, kamScore, priority, accountCompleteness, accountRecommendations } from "./intelligence-core.mjs";

const origin = "https://inteligencia-design.github.io";
const headers = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Cache-Control": "no-store",
  "Vary": "Origin",
};
const stages = ["Primeira conversa", "Diagnóstico SPIN", "Solução validada", "Proposta", "Negociação", "Ganha", "Perdida"];
const limits = { contact:100, forecast:10, outcome:20, next:150, due:10, evidence:650, s:650, p:650, i:650, n:650 };
const empty = status => new Response(null, { status, headers });
const json = (body,status=200) => Response.json(body,{status,headers});
const bad = message => json({error:message},422);
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const date = value => value === "" || (/^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value);
const today = () => new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const selection = "id,company_id,product,owner,value,stage,details,history,version";
function forClient(row) {
  const {details,history,...fields}=row;
  return {...details,...fields,history:history.map(({stage,date,label})=>({stage,date,label}))};
}
async function readRows(db,table,columns,orderBy="id") {
  const rows=[];
  for(let first=0;;first+=500){
    const {data,error}=await db.from(table).select(columns).order(orderBy).range(first,first+499);
    if(error)throw error;
    rows.push(...data);
    if(data.length<500)return rows;
  }
}

const accountActions=new Set(["account-profile-save","account-record-save","account-record-archive","opportunity-intelligence-save","lifecycle-change","intelligence-rules-save","intelligence-rules-preview","connect-task-create"]);
const recordTypes=new Set(["contact","product_interest","purchase","interaction","action","recovery","buying_cycle"]);
const validObject=(x,max=64000)=>x&&typeof x==="object"&&!Array.isArray(x)&&new TextEncoder().encode(JSON.stringify(x)).length<=max;
const isText=(x,max=1000,required=false)=>typeof x==="string"&&x.length<=max&&(!required||Boolean(x.trim()));
function deepMerge(base,override){const out={...base};for(const [k,v] of Object.entries(override||{}))out[k]=v&&typeof v==="object"&&!Array.isArray(v)?deepMerge(base[k]&&typeof base[k]==="object"?base[k]:{},v):v;return out;}
function normalizedFactors(input,keys){
 const out={};
 for(const key of Object.keys(keys)){const v=input?.[key];if(!v||!Number.isInteger(v.level)||![0,25,50,75,100].includes(v.level)||!isText(v.evidence,1500))continue;
  out[key]={level:v.level,evidence:v.evidence.trim(),evidence_kind:isText(v.evidence_kind,40)?v.evidence_kind:"internal_assessment",source_quality:["confirmed","estimated","self_declared","public_source","stale","not_reported"].includes(v.source_quality)?v.source_quality:"not_reported",validated_at:isText(v.validated_at,40)?v.validated_at:new Date().toISOString()};
  if(Number.isFinite(Number(v.days))&&Number(v.days)>=0&&Number(v.days)<=3650)out[key].days=Number(v.days);
 }
 return out;
}
const customerEvidence=factor=>Boolean(factor?.evidence&&["customer_statement","rfq","purchase_order","customer_commitment"].includes(factor.evidence_kind));
const confirmedIntent=factors=>Boolean(factors?.intent?.level>0&&customerEvidence(factors.intent));
function factorRules(row){return deepMerge(DEFAULT_RULES,row?.rules||{});}
function fromRowsBy(rows,key){const m=new Map();for(const row of rows){if(!m.has(row[key]))m.set(row[key],[]);m.get(row[key]).push(row);}return m;}
async function buildIntelligence(db,accounts,deals,userId){
 const [profiles,records,oppRows,eventRows,ruleRows,duplicateRows]=await Promise.all([
  readRows(db,"mn_crm_accounts","company_id,intelligence,updated_at","company_id"),
  readRows(db,"mn_crm_account_intelligence_records","id,company_id,opportunity_id,record_type,payload,evidence_source,source_quality,observed_at,next_review_at,idempotency_key,created_by,updated_by,created_at,updated_at,archived_at","company_id"),
  readRows(db,"mn_crm_opportunity_intelligence","opportunity_id,factors,bant,spin,score,completeness,temperature,priority,priority_reason,version,updated_by,updated_at","opportunity_id"),
  readRows(db,"mn_crm_lifecycle_events","id,company_id,from_stage,to_stage,reason,source,idempotency_key,changed_by,created_at","company_id"),
  readRows(db,"mn_crm_intelligence_rules","version,rules,is_active,note,created_by,created_at","version"),
  readRows(db,"mn_crm_account_duplicate_candidates","key_type,key_value,company_ids,company_count","key_type")
 ]);
 const rules=factorRules(ruleRows.find(x=>x.is_active));
 const profileBy=new Map(profiles.map(x=>[x.company_id,x]));
 const recordsBy=fromRowsBy(records.filter(x=>!x.archived_at),"company_id");
 const eventsBy=fromRowsBy(eventRows,"company_id");
 const oppIntelBy=new Map(oppRows.map(x=>[x.opportunity_id,x]));
 
 const decoratedDeals=deals.map(d=>{
  const i=oppIntelBy.get(d.id)||{};const factors=normalizedFactors(i.factors,{...DEFAULT_RULES.leadScoring.weights});
  const scoring=leadScore(factors,rules);const bant=bantSummary(i.bant||{});
  const temperature={top:"hot",middle:"warm",low:"cold",unknown:"unknown"}[scoring.classification];
  const intent=confirmedIntent(factors);
  const need=i.bant?.need?.status==="confirmed"&&isText(i.bant.need.evidence,1000);
  const windowDays=customerEvidence(factors.window)?factors.window.days??null:null;
  const p=priority({temperature,needConfirmed:need,intentConfirmed:Boolean(intent),windowDays,urgent:Boolean(i.spin?.commitment?.urgent),lifecycle:"",recovery:false,leadEvidence:scoring.completion>0,hasNextAction:Boolean(d.details?.next&&d.details?.due)},rules);
  const spin=i.spin||{};const qualified=scoring.classification!=="unknown"&&need&&spin.need?.kind==="explicit";
  return {...forClient(d),intelligence:{factors,bant:i.bant||{},bant_summary:bant,spin,lead_score:scoring.score,lead_score_completion:scoring.completion,temperature,temperature_code:scoring.classification,priority:p.value,priority_reason:p.reason,qualified,version:i.version||0,updated_at:i.updated_at||null}};
 });
 const decoratedBy=fromRowsBy(decoratedDeals,"company_id");
 const todayDate=new Date();const todayText=today();const freshMs=rules.accountFreshnessDays*86400000;
 const output=accounts.map(a=>{
  const profile=profileBy.get(a.company_id)?.intelligence||{};
  const allRecords=recordsBy.get(a.company_id)||[];
  const items=allRecords.map(x=>({...x,payload:x.payload||{}}));
  const contacts=items.filter(x=>x.record_type==="contact");
  const products=items.filter(x=>x.record_type==="product_interest");
  const purchases=items.filter(x=>x.record_type==="purchase").map(x=>x.payload);
  const activities=items.filter(x=>x.record_type==="interaction");
  const actions=items.filter(x=>x.record_type==="action");
  const opps=decoratedBy.get(a.company_id)||[];
  const icp=icpScore(profile.icp_factors||{},rules);
  const expected=Number(profile.expected_cycle_days)||null;
  const purchase= purchaseMetrics(purchases,expected,todayDate);
  const rfm=classifyRfm(purchase,rules);
  const eventHistory=eventsBy.get(a.company_id)||[];
  const qualified=opps.some(o=>o.intelligence.qualified);
  const life=lifecycleStage({account:{...profile,first_contact_at:activities[0]?.observed_at},purchases,activities,qualified,expectedCycleDays:expected,events:eventHistory,today:todayDate});
  const kam=kamScore(profile.kam_factors||{},profile.kam_override||null,rules);
  const best=opps.reduce((acc,o)=>!acc||o.intelligence.lead_score>acc.intelligence.lead_score?o:acc,null);
  const nextExpected=profile.next_expected_purchase_at?Math.ceil((new Date(profile.next_expected_purchase_at)-todayDate)/86400000):null;
  const windowFactor=best?.intelligence?.factors?.window;
  const urgencyWindow=(customerEvidence(windowFactor)?windowFactor.days:null)??nextExpected;
  const accountPriority=priority({temperature:best?.intelligence?.temperature||"unknown",intentConfirmed:confirmedIntent(best?.intelligence?.factors),needConfirmed:Boolean(best?.intelligence?.bant?.need?.status==="confirmed"),windowDays:urgencyWindow,urgent:Boolean(best?.intelligence?.spin?.commitment?.urgent),lifecycle:life.stage,recovery:Boolean(profile.recovery_stage),disqualified:life.stage==="L7",contactRestricted:Boolean(profile.contact_restrictions),leadEvidence:life.stage!=="L0",hasNextAction:Boolean(actions.some(x=>x.payload.status!=="done"))},rules);
  const completeness=accountCompleteness({...a,...profile,...profile.field_overrides,phones:a.phones||contacts.map(x=>x.payload.phone).filter(Boolean).join(" "),emails:a.emails||contacts.map(x=>x.payload.email).filter(Boolean).join(" ")},contacts,products);
  const stale=items.filter(x=>Date.now()-new Date(x.observed_at).getTime()>freshMs).length+(profile.updated_at&&Date.now()-new Date(profile.updated_at).getTime()>freshMs?1:0);
  const overrides=profile.field_overrides||{};
  return {...a,...overrides,intelligence:profile,contacts:contacts.map(x=>x.payload),products:products.map(x=>x.payload),purchases:purchases.filter(x=>x.status==="executed"),activities:activities.map(x=>x.payload),actions:actions.map(x=>({...x.payload,id:x.id,opportunity_id:x.opportunity_id})),opportunities:opps,lead_temperature:best?.intelligence?.temperature||"unknown",lead_score:best?.intelligence?.lead_score??null,icp,rfm,kam,lifecycle_stage:life.stage,lifecycle_reason:life.reason,lifecycle_automatic:life.automatic,lifecycle_events:eventHistory,priority:accountPriority,quality:completeness,stale_records:stale,duplicate_candidates:duplicateRows.filter(x=>x.company_ids?.includes(a.company_id)),purchase_metrics:purchase,expected_cycle_days:purchase.cycleDays||expected,recovery_stage:profile.recovery_stage||null,next_expected_days:nextExpected,record_ids:items.map(x=>({id:x.id,record_type:x.record_type}))};
 });
 const recommendations=accountRecommendations({accounts:output,opportunities:decoratedDeals,today:todayDate});
 const lifecycleCounts=Object.fromEntries(["L0","L1","L2","L3","L4","L5","L6","L7"].map(k=>[k,output.filter(a=>a.lifecycle_stage===k).length]));
 const priorityCounts=Object.fromEntries(["P1","P2","P3","P4","P5"].map(k=>[k,output.filter(a=>a.priority.value===k).length]));
 const stageProbabilities=rules.stageProbabilities||DEFAULT_RULES.stageProbabilities;
 const open=decoratedDeals.filter(d=>!["Ganha","Perdida"].includes(d.stage));
 const purchases=output.flatMap(a=>a.purchases);
 const metrics={companies:output.length,leads:output.filter(a=>["L1","L2"].includes(a.lifecycle_stage)).length,temperature:Object.fromEntries(["hot","warm","cold","unknown"].map(k=>[k,decoratedDeals.filter(d=>d.intelligence.temperature===k).length])),lifecycle:lifecycleCounts,priority:priorityCounts,origins:Object.fromEntries(["active_outbound","reactive_inbound","referral","existing_relationship","unknown"].map(k=>[k,output.filter(a=>(a.intelligence.origin_category||"unknown")===k).length])),kam:Object.fromEntries(["S","A","B","C","U"].map(k=>[k,output.filter(a=>a.kam.classification===k).length])),rfm_available:output.filter(a=>a.rfm.code).length,potential_estimated:output.reduce((s,a)=>s+Number(a.financial_value_nature==="estimated"?a.financial_value||0:0),0),revenue_realized:purchases.reduce((s,p)=>s+Number(p.net_amount||0),0),pipeline_open:open.reduce((s,d)=>s+Number(d.value||0),0),forecast_weighted:open.reduce((s,d)=>s+Number(d.value||0)*Number(stageProbabilities[d.stage]??0)/100,0),actions_overdue:output.reduce((s,a)=>s+a.actions.filter(x=>x.due&&x.due<todayText&&x.status!=="done").length,0),opportunities_without_next_action:open.filter(d=>!d.next||!d.due).length,incomplete_accounts:output.filter(a=>a.quality.score<80).length,stale_records:output.reduce((s,a)=>s+a.stale_records,0),duplicate_groups:duplicateRows.length,radar_count:recommendations.length};
 return {accounts:output,deals:decoratedDeals,accountRecords:records.filter(x=>!x.archived_at),lifecycleEvents:eventRows,opportunityIntelligence:oppRows,rules:ruleRows.map(x=>({version:x.version,is_active:x.is_active,note:x.note,rules:x.rules,created_at:x.created_at})),duplicateCandidates:duplicateRows,recommendations,metrics,canManageSettings:Boolean(userId)};
}

function validateRecordPayload(type,p){
 if(!validObject(p,32768))return "Os dados do registro são inválidos ou excedem o limite.";
 const limitsByType={contact:{name:160,title:120,department:120,email:254,phone:80,preferred_channel:40,buying_role:60,contact_restrictions:600,source:500},product_interest:{category:120,subcategory:120,product:160,ncm:16,specification:600,application:500,unit:20,supplier:160,source:500},purchase:{product:160,external_reference:120,currency:3,source:100,evidence:1000,unit:20,status:20},interaction:{kind:40,summary:1200,evidence:1500,outcome:80,commitment:800,owner:120},action:{title:160,owner:120,due:10,status:20,objective:600,priority:10},recovery:{stage:80,reason:120,reason_detail:800,owner:120,next_action:600},buying_cycle:{product:160,cycle_days:100,seasonality:250,next_expected_purchase_at:40,reason:800}};
 for(const [key,max] of Object.entries(limitsByType[type]||{}))if(p[key]!==undefined&&(!isText(p[key],max)||p[key].includes("\\0")))return `Campo inválido: ${key}.`;
 if(type==="contact"&&!p.name?.trim())return "Informe o nome do contato.";
 if(type==="product_interest"&&!p.product?.trim())return "Informe o produto de interesse.";
 if(type==="purchase"){
  if(!["executed","cancelled"].includes(p.status))return "Compra precisa estar efetivada ou cancelada.";
  if(p.status==="executed"&&(!isText(p.executed_at,10,true)||!date(p.executed_at)||p.executed_at>today()||!isText(p.evidence,1000,true)||!isText(p.source,100,true)||p.source==="contract_archive"||p.source==="proposal"||p.source==="quote"))return "Registre a compra efetivada com evidência verificável; contratos arquivados e propostas não valem como compra.";
  if(p.net_amount!==undefined&&(!Number.isFinite(Number(p.net_amount))||Number(p.net_amount)<0))return "Valor líquido inválido.";
  if(p.quantity_kg!==undefined&&(!Number.isFinite(Number(p.quantity_kg))||Number(p.quantity_kg)<=0))return "Quantidade inválida.";
 }
 if(type==="action"&&(!p.title?.trim()||p.due&&!date(p.due)))return "A ação precisa de título e prazo válido.";
 if(type==="buying_cycle"&&p.cycle_days!==undefined&&(!Number.isFinite(Number(p.cycle_days))||Number(p.cycle_days)<1||Number(p.cycle_days)>3650))return "Informe um ciclo de compra entre 1 e 3650 dias.";
 if(type==="interaction"&&!p.summary?.trim())return "Descreva a interação comercial.";
 return null;
}
const profileFields=new Set(["manual_temperature","group_name","country","cnae","company_size","internal_owner","origin_initial","origin_category","origin_channel","source_campaign","entered_at","first_contact_at","icp_factors","kam_factors","kam_override","expected_cycle_days","next_expected_purchase_at","seasonality_hold_until","seasonality","lifecycle_override","lifecycle_override_reason","disqualification_evidence","contact_restrictions","account_cadence","recovery_stage","recovery_reason","inactive_reason","next_action","profile_notes","field_metadata","field_overrides","manual_kam_review"]);
async function classificationEvent(db,{companyId,opportunityId=null,type,beforeValue=null,afterValue,reason,actor,source="user"}){
 return db.from("mn_crm_classification_events").insert({company_id:companyId,opportunity_id:opportunityId,classification_type:type,before_value:beforeValue,after_value:afterValue,reason,source,changed_by:actor});
}
async function accountProfileSave(db,body,actor){
 const companyId=Number(body.company_id),patch=body.profile;
 if(!Number.isSafeInteger(companyId)||companyId<1||!validObject(patch,64000))return empty(400);
 if(Object.keys(patch).some(k=>!profileFields.has(k)))return bad("O perfil contém campos não permitidos.");
 if(patch.manual_temperature!==undefined&&![null,"hot","warm","cold"].includes(patch.manual_temperature))return bad("Selecione uma temperatura válida para o lead.");
 if(patch.manual_temperature!==undefined){
  const account=await db.from("mn_crm_account_dashboard").select("has_contract").eq("company_id",companyId).maybeSingle();
  if(account.error)return empty(503);
  if(!account.data)return empty(404);
  if(account.data.has_contract)return bad("Clientes com contrato ficam fora da classificação de leads.");
 }
 if(patch.origin_category!==undefined&&!["active_outbound","reactive_inbound","referral","existing_relationship","unknown"].includes(patch.origin_category))return bad("Origem comercial inválida.");
 if(patch.field_overrides!==undefined){const allowed=new Set(["cnpj","address","postal_code","municipality","state","phones","emails","website","segment","additional_segments","likely_application","activity_description","country","cnae","company_size"]);if(!validObject(patch.field_overrides,12000)||Object.keys(patch.field_overrides).some(k=>!allowed.has(k))||Object.values(patch.field_overrides).some(v=>typeof v!=="string"||v.length>800))return bad("Correção cadastral inválida.");}
 if(patch.origin_channel!==undefined&&!["phone","email","whatsapp","linkedin","website","trade_fair","sales_visit","partner","market_research","other","unknown"].includes(patch.origin_channel))return bad("Canal comercial inválido.");
 if(patch.expected_cycle_days!==undefined&&patch.expected_cycle_days!==null&&(!Number.isFinite(Number(patch.expected_cycle_days))||Number(patch.expected_cycle_days)<1||Number(patch.expected_cycle_days)>3650))return bad("Ciclo esperado fora do intervalo permitido.");
 if(patch.lifecycle_override!==undefined&&!([null,"","L4","L5","L7"].includes(patch.lifecycle_override)))return bad("A transição manual aceita L4, L5 ou L7; demais etapas dependem de evidências.");
 if(patch.lifecycle_override&& !isText(patch.lifecycle_override_reason,1000,true))return bad("Justifique a alteração manual do ciclo de vida.");
 if(patch.lifecycle_override==="L7"&&!isText(patch.disqualification_evidence,1000,true))return bad("Registre a evidência de desqualificação.");
 const current=await db.from("mn_crm_accounts").select("intelligence,updated_at").eq("company_id",companyId).maybeSingle();
 if(current.error)return empty(503);
 const old=current.data?.intelligence||{};const version=Number(old.version)||0;
 if(body.version!==version)return empty(409);
 const merged={...old,...patch,version:version+1};
 if(patch.manual_temperature!==undefined&&patch.manual_temperature!==(old.manual_temperature??null))merged.manual_temperature_updated_at=new Date().toISOString();
 if(patch.origin_initial!==undefined&&old.origin_initial&&patch.origin_initial!==old.origin_initial)return bad("A origem inicial é preservada; registre novos canais nas interações.");
 merged.origin_initial=old.origin_initial||patch.origin_initial||patch.origin_category||null;
 if(patch.field_overrides?.cnpj){const norm=patch.field_overrides.cnpj.replace(/\D/g,"");if(norm&&!/^\d{14}$/.test(norm))return bad("O CNPJ precisa ter 14 dígitos.");if(norm){const dup=await db.from("mn_pipeline_homologacao_companies").select("id").neq("id",companyId).eq("cnpj",norm).limit(1);if(dup.error)return empty(503);if(dup.data?.length)return bad("Este CNPJ já está associado a outra empresa. Registre como duplicidade potencial para revisão, sem mesclar automaticamente.");}}
 const fields={intelligence:merged,updated_at:new Date().toISOString(),updated_by:actor};
 const accounts=db.from("mn_crm_accounts");
 const mutation=current.data
  ? accounts.update(fields).eq("company_id",companyId).eq("updated_at",current.data.updated_at)
  : accounts.insert({company_id:companyId,...fields});
 const updated=await mutation.select("company_id,intelligence,updated_at").maybeSingle();
 if(updated.error)return updated.error.code==="23503"?empty(404):updated.error.code==="23505"?empty(409):empty(503);
 if(!updated.data)return empty(409);
 const auditFields=[["manual_temperature","temperature"],["origin_category","origin"],["icp_factors","icp"],["kam_override","kam"],["lifecycle_override","lifecycle"]];
 for(const [field,type] of auditFields){if(JSON.stringify(old[field]??null)!==JSON.stringify(merged[field]??null)){
  
  if(type==="lifecycle"&&merged[field]){const ev=await db.from("mn_crm_lifecycle_events").insert({company_id:companyId,from_stage:old[field]||null,to_stage:merged[field],reason:merged.lifecycle_override_reason||"Revisão manual do ciclo de vida",source:"manual",changed_by:actor});if(ev.error)return empty(503);}
  const reason=field==="manual_temperature"?"Classificação manual da temperatura do lead":type==="lifecycle"?merged.lifecycle_override_reason||"Remoção da revisão manual do ciclo":`Atualização de ${field}`;
  const ev=await classificationEvent(db,{companyId,type,beforeValue:old[field]??null,afterValue:merged[field]??null,reason,actor});if(ev.error)return empty(503);
 }}
 return json({profile:updated.data.intelligence,updated_at:updated.data.updated_at});
}
async function accountRecordSave(db,body,actor){
 const companyId=Number(body.company_id),type=body.record_type,p=body.payload;
 if(!Number.isSafeInteger(companyId)||companyId<1||!recordTypes.has(type)||!validObject(p,32768))return empty(400);
 const invalid=validateRecordPayload(type,p);if(invalid)return bad(invalid);
 if(type==="purchase"&&p.status==="executed"&&body.source_quality!=="confirmed")return bad("Compra efetivada exige qualidade da fonte confirmada.");
 if(!["confirmed","estimated","self_declared","public_source","stale","not_reported"].includes(body.source_quality||"not_reported"))return bad("Classificação da fonte inválida.");
 if(body.opportunity_id){if(!uuid.test(body.opportunity_id))return empty(400);const o=await db.from("mn_crm_opportunities").select("company_id").eq("id",body.opportunity_id).maybeSingle();if(o.error)return empty(503);if(!o.data||Number(o.data.company_id)!==companyId)return bad("A oportunidade não pertence a esta empresa.");}
 const id=body.id&&uuid.test(body.id)?body.id:crypto.randomUUID();
 const key=isText(body.idempotency_key,180)?body.idempotency_key:crypto.randomUUID();
 const fields={company_id:companyId,opportunity_id:body.opportunity_id||null,record_type:type,payload:p,evidence_source:isText(body.evidence_source,1000)?body.evidence_source.trim():null,source_quality:body.source_quality||"not_reported",observed_at:isText(body.observed_at,40)&&Number.isFinite(Date.parse(body.observed_at))?body.observed_at:new Date().toISOString(),next_review_at:isText(body.next_review_at,40)&&Number.isFinite(Date.parse(body.next_review_at))?body.next_review_at:null,idempotency_key:key,updated_by:actor,updated_at:new Date().toISOString()};
 let result;
 if(body.id){
  if(!uuid.test(body.id))return empty(400);
  const old=await db.from("mn_crm_account_intelligence_records").select("created_by,updated_at,record_type,payload").eq("id",id).eq("company_id",companyId).maybeSingle();
  if(old.error)return empty(503);if(!old.data)return empty(404);
  if(body.updated_at&&old.data.updated_at!==body.updated_at)return empty(409);
  if(old.data.record_type==="purchase"&&old.data.payload?.status==="executed"&&p.status!=="cancelled"&&JSON.stringify(old.data.payload)!==JSON.stringify(p))return bad("Compra efetivada é imutável; cancele com justificativa e registre uma correção com nova referência.");
  result=await db.from("mn_crm_account_intelligence_records").update(fields).eq("id",id).eq("updated_at",old.data.updated_at).select("id,company_id,opportunity_id,record_type,payload,source_quality,observed_at,updated_at").maybeSingle();
 }else result=await db.from("mn_crm_account_intelligence_records").insert({...fields,id,created_by:actor}).select("id,company_id,opportunity_id,record_type,payload,source_quality,observed_at,updated_at").maybeSingle();
 if(result.error?.code==="23505")return empty(409);if(result.error)return empty(503);if(!result.data)return empty(409);
 if(type==="purchase"&&p.status==="executed"){
  const oldEvents=await db.from("mn_crm_lifecycle_events").select("to_stage,created_at").eq("company_id",companyId).order("created_at",{ascending:false}).limit(20);
  if(oldEvents.error)return empty(503);
  if(oldEvents.data?.some(x=>x.to_stage==="L5")){
   const transition=await db.from("mn_crm_lifecycle_events").insert({company_id:companyId,from_stage:"L5",to_stage:"L6",reason:"Compra efetivada após o período de inatividade",source:"purchase",idempotency_key:`purchase-reactivation:${result.data.id}`,changed_by:actor});
   if(transition.error&&transition.error.code!=="23505")return empty(503);
   if(!transition.error){const audit=await classificationEvent(db,{companyId,type:"lifecycle",beforeValue:"L5",afterValue:"L6",reason:"Compra efetivada após período de inatividade",actor,source:"purchase"});if(audit.error)return empty(503);}
  }
 }
 return json({record:result.data});
}
async function accountRecordArchive(db,body,actor){
 if(!uuid.test(body.id||"")||!Number.isSafeInteger(Number(body.company_id)))return empty(400);
 const old=await db.from("mn_crm_account_intelligence_records").select("id,record_type,payload,updated_at").eq("id",body.id).eq("company_id",Number(body.company_id)).is("archived_at",null).maybeSingle();
 if(old.error)return empty(503);if(!old.data)return empty(404);
 if(old.data.record_type==="purchase"&&old.data.payload?.status==="executed"){
  if(!isText(body.reason,1000,true))return bad("Justifique o cancelamento da compra efetivada.");
  const upd=await db.from("mn_crm_account_intelligence_records").update({payload:{...old.data.payload,status:"cancelled",cancellation_reason:body.reason.trim()},updated_by:actor,updated_at:new Date().toISOString()}).eq("id",body.id).eq("updated_at",old.data.updated_at).select("id").maybeSingle();
  return upd.error?empty(503):upd.data?json({archived:false,cancelled:true}):empty(409);
 }
 const upd=await db.from("mn_crm_account_intelligence_records").update({archived_at:new Date().toISOString(),updated_by:actor,updated_at:new Date().toISOString()}).eq("id",body.id).eq("updated_at",old.data.updated_at).select("id").maybeSingle();
 return upd.error?empty(503):upd.data?json({archived:true}):empty(409);
}
async function opportunityIntelligenceSave(db,body,actor){
 if(!uuid.test(body.opportunity_id||"")||!validObject(body.bant||{},12000)||!validObject(body.spin||{},24000))return empty(400);
 const deal=await db.from("mn_crm_opportunities").select("id,company_id,stage,value,details").eq("id",body.opportunity_id).maybeSingle();
 if(deal.error)return empty(503);if(!deal.data)return empty(404);
 const ruleRow=await db.from("mn_crm_intelligence_rules").select("rules").eq("is_active",true).maybeSingle();
 if(ruleRow.error)return empty(503);
 const rules=factorRules(ruleRow.data);
 const keys=Object.keys(DEFAULT_RULES.leadScoring.weights),factors=normalizedFactors(body.factors,DEFAULT_RULES.leadScoring.weights);
 if(Object.keys(body.factors||{}).some(k=>!keys.includes(k)))return bad("Critério de pontuação desconhecido.");
 const dimensions=["budget","authority","need","timing"],bant={};
 for(const k of dimensions){const v=body.bant?.[k]||{};if(!["unknown","not_identified","partial","confirmed"].includes(v.status||"unknown")||!isText(v.evidence||"",1000))return bad(`BANT inválido em ${k}.`);if(v.status==="confirmed"&&!v.evidence?.trim())return bad(`A dimensão ${k} precisa de evidência para ser confirmada.`);bant[k]={status:v.status||"unknown",evidence:v.evidence||"",value:isText(v.value||"",150)?v.value:"",responsible:isText(v.responsible||"",120)?v.responsible:"",validated_at:isText(v.validated_at||"",40)?v.validated_at:new Date().toISOString()};}
 const scoring=leadScore(factors,rules),spin=body.spin||{};const temperature={top:"hot",middle:"warm",low:"cold",unknown:"unknown"}[scoring.classification];
 if(spin.need?.kind&&! ["uninvestigated","implicit","explicit"].includes(spin.need.kind))return bad("Classificação da necessidade SPIN inválida.");
 if(spin.meeting_outcome&&! ["advance","continue","refusal","purchase_order"].includes(spin.meeting_outcome))return bad("Resultado da reunião inválido.");
 if(spin.meeting_outcome==="advance"&&(!isText(spin.commitment?.text,800,true)||!isText(spin.commitment?.owner,120,true)||!date(spin.commitment?.due||"")))return bad("Avanço comercial exige compromisso, responsável e prazo.");
 const need=bant.need.status==="confirmed"&&bant.need.evidence.trim();const win=factors.window?.days;
 const p=priority({temperature,intentConfirmed:confirmedIntent(factors),needConfirmed:Boolean(need),windowDays:customerEvidence(factors.window)?win??null:null,urgent:Boolean(spin.commitment?.urgent),leadEvidence:scoring.completion>0,hasNextAction:Boolean(deal.data.details?.next&&deal.data.details?.due)},rules);
 const old=await db.from("mn_crm_opportunity_intelligence").select("version,score,temperature,priority,factors").eq("opportunity_id",body.opportunity_id).maybeSingle();
 if(old.error)return empty(503);const version=old.data?.version||0;if(body.version!==version)return empty(409);
 const fields={opportunity_id:body.opportunity_id,factors,bant,spin,score:scoring.score,completeness:scoring.completion,temperature,priority:p.value,priority_reason:p.reason,version:version+1,updated_by:actor,updated_at:new Date().toISOString()};
 const saved=old.data?await db.from("mn_crm_opportunity_intelligence").update(fields).eq("opportunity_id",body.opportunity_id).eq("version",version).select().maybeSingle():await db.from("mn_crm_opportunity_intelligence").insert(fields).select().maybeSingle();
 if(saved.error)return empty(503);if(!saved.data)return empty(409);
 for(const [type,beforeValue,afterValue] of [["lead_score",old.data?.score??null,scoring.score],["temperature",old.data?.temperature??null,scoring.classification],["priority",old.data?.priority??null,p.value]])if(beforeValue!==afterValue){const audit=await classificationEvent(db,{companyId:deal.data.company_id,opportunityId:body.opportunity_id,type,beforeValue,afterValue,reason:"Recalculado com evidências registradas",actor,source:"rule"});if(audit.error)return empty(503);}
 return json({intelligence:{...fields,bant_summary:bantSummary(bant)}});
}
function validRules(rules){
 if(!validObject(rules,64000))return false;
 for(const group of ["leadScoring","icp","kam"]){const weights=rules[group]?.weights;if(!weights||Object.values(weights).some(v=>!Number.isInteger(v)||v<0)||Object.values(weights).reduce((a,b)=>a+b,0)!==100)return false;}
 if(!Array.isArray(rules.rfm?.frequency)||!Array.isArray(rules.rfm?.monetary)||rules.rfm.frequency.length!==4||rules.rfm.monetary.length!==4)return false;
 return [rules.rfm.frequency,rules.rfm.monetary].every(band=>band.every((n,i,a)=>Number.isFinite(n)&&n>=0&&(i===0||a[i-1]<n)));
}
async function saveRules(db,body,actor){
 if(!validRules(body.rules))return bad("Regras inválidas: pesos devem somar 100 e faixas RFM devem ser crescentes.");
 const latest=await db.from("mn_crm_intelligence_rules").select("version").order("version",{ascending:false}).limit(1).maybeSingle();if(latest.error)return empty(503);
 const version=(latest.data?.version||0)+1;
 const off=await db.from("mn_crm_intelligence_rules").update({is_active:false}).eq("is_active",true);if(off.error)return empty(503);
 const saved=await db.from("mn_crm_intelligence_rules").insert({version,rules:{...body.rules,version},is_active:true,note:isText(body.note,500)?body.note.trim():"Regras atualizadas",created_by:actor}).select("version,rules,is_active,note,created_at").single();
 return saved.error?empty(503):json({rules:saved.data});
}
async function createConnectTask(db,body,actor){
 const companyId=Number(body.company_id);if(!Number.isSafeInteger(companyId)||companyId<1||!isText(body.title,120,true)||!isText(body.due,10,true)||!date(body.due))return empty(400);
 if(body.opportunity_id){const o=await db.from("mn_crm_opportunities").select("company_id").eq("id",body.opportunity_id).maybeSingle();if(o.error)return empty(503);if(!o.data||Number(o.data.company_id)!==companyId)return bad("A oportunidade não pertence a esta empresa.");}
 const user=await db.auth.admin.getUserById(actor);if(user.error||!user.data?.user)return empty(503);
 const email=isText(user.data.user.email||"",254)?user.data.user.email:"";const id=crypto.randomUUID();
 const company=await db.from("mn_pipeline_homologacao_companies").select("name").eq("id",companyId).maybeSingle();if(company.error)return empty(503);if(!company.data)return empty(404);
 const title=`${company.data.name}: ${body.title.trim()}`.slice(0,120);
 const row={id,creator_id:actor,assignee_id:actor,title,stage:0,response:"",feedback:"",revision:0,updated_at:new Date().toISOString(),attachments:[],creator_email:email,assignee_email:email,metadata:{source:"lead_intelligence",company_id:companyId,opportunity_id:body.opportunity_id||null,due:body.due||null,objective:isText(body.objective||"",600)?body.objective||"":""}};
 const saved=await db.from("mn_connect_task_workflow").insert(row).select("id,title,stage,updated_at,metadata").single();
 return saved.error?empty(503):json({task:saved.data});
}

const quoteFields="id,opportunity_id,snapshot,supplier,supplier_cnpj,customer_cnpj,notes,sent_on,created_at,version";
const inputFields=["client","product","orig","qty","fx","days","freight","pickup","payment","taxDisplay","budgetReference","deliveryMonth","imp","broker","tank","mode","margin","manual","sis","afr","sind","pisC","cofC","desp","icms","tankRate","anvisa","pisV","cofV","fin"];
const resultFields=["Preço de venda / kg","Preço de venda / tonelada","Faturamento total","Custo total","Lucro bruto","Margem","NET / kg","Custo / kg","Imposto de importação"];
const cnpj=value=>typeof value==="string"&&/^(?:\d{14})?$/.test(value);
const validDeliveryMonth=value=>typeof value==="string"&&(value===""||/^\d{4}-(0[1-9]|1[0-2])$/.test(value));
function cleanSnapshot(snapshot){
  if(!snapshot||typeof snapshot!=="object"||!snapshot.inputs||!snapshot.results)return null;
  const inputs={},results={};
  for(const field of inputFields){
    const value=snapshot.inputs[field]??"";
    if(typeof value!=="string"||value.length>150)return null;
    inputs[field]=value;
  }
  for(const field of resultFields){
    const value=snapshot.results[field];
    if(typeof value!=="string"||!value.trim()||value.length>80)return null;
    results[field]=value;
  }
  if(!validDeliveryMonth(inputs.deliveryMonth))return null;
  if(!inputs.client||!["PO","PS","PKO","PKS"].includes(inputs.product)||!inputs.qty||!inputs.fx)return null;
  return {inputs,results};
}

async function quotes(db,body,actor){
  if(body.action==="quotes-list"){
    const records=await readRows(db,"mn_crm_quotes",quoteFields);
    return json({quotes:records.sort((a,b)=>b.created_at.localeCompare(a.created_at))});
  }
  const q=body.quote;
  if(!q||typeof q.id!=="string"||!uuid.test(q.id)||
    !(q.opportunity_id===null||typeof q.opportunity_id==="string"&&uuid.test(q.opportunity_id))||
    typeof q.supplier!=="string"||q.supplier.length>140||
    !cnpj(q.supplier_cnpj)||!cnpj(q.customer_cnpj)||typeof q.notes!=="string"||q.notes.length>1200||
    typeof q.sent_on!=="string"||!date(q.sent_on)||q.sent_on>today())return empty(400);
  if(q.sent_on&&!q.opportunity_id)return bad("Vincule uma oportunidade para registrar o envio.");
  const fields={opportunity_id:q.opportunity_id,supplier:q.supplier.trim(),supplier_cnpj:q.supplier_cnpj,
    customer_cnpj:q.customer_cnpj,notes:q.notes.trim(),sent_on:q.sent_on||null,updated_by:actor,
    updated_at:new Date().toISOString()};
  let write;
  if(q.version===null){
    const snapshot=cleanSnapshot(q.snapshot);
    if(!snapshot)return bad("Finalize um cálculo na calculadora oficial antes de salvar.");
    write=db.from("mn_crm_quotes").insert({...fields,id:q.id,snapshot,created_by:actor});
  }else{
    if(!Number.isSafeInteger(q.version)||q.version<1)return empty(400);
    const update={...fields,version:q.version+1};
    if(q.snapshot?.inputs&&Object.hasOwn(q.snapshot.inputs,"client")){
      const client=q.snapshot.inputs.client;
      if(typeof client!=="string"||!client.trim()||client.trim().length>150)return bad("Informe uma indicação válida.");
      const current=await db.from("mn_crm_quotes").select("snapshot,version").eq("id",q.id).maybeSingle();
      if(current.error)return empty(503);
      if(!current.data||current.data.version!==q.version)return empty(409);
      if(!current.data.snapshot?.inputs)return bad("Proposta sem parâmetros válidos.");
      const budgetReference=q.snapshot.inputs.budgetReference;
      const deliveryMonth=q.snapshot.inputs.deliveryMonth;
      if(deliveryMonth!==undefined&&!validDeliveryMonth(deliveryMonth))return bad("Informe um mês de entrega válido.");
      if(budgetReference!==undefined&&(typeof budgetReference!=="string"||budgetReference.length>150))return bad("Informe um número de proposta válido.");
      update.snapshot={...current.data.snapshot,inputs:{...current.data.snapshot.inputs,client:client.trim(),
        ...(budgetReference===undefined?{}:{budgetReference:budgetReference.trim()}),
        ...(deliveryMonth===undefined?{}:{deliveryMonth})}};
    }
    write=db.from("mn_crm_quotes").update(update).eq("id",q.id).eq("version",q.version);
  }
  const result=await write.select(quoteFields).maybeSingle();
  if(result.error?.code==="23503")return bad("A oportunidade selecionada não está disponível.");
  if(result.error?.code==="23505")return empty(409);
  if(result.error)return empty(503);
  return result.data?json({quote:result.data}):empty(409);
}

async function negotiation(db,body,user){
 const d=body.deal;
 if(typeof d?.id!=="string"||!uuid.test(d.id))return bad("Oportunidade inválida.");
 const exists=await db.from("mn_crm_opportunities").select("id").eq("id",d.id).maybeSingle();
 if(exists.error)return empty(503);
 if(!exists.data)return empty(404);
 const rows=db.from("mn_crm_negotiation_activity");
 const bucket=db.storage.from("crm-negotiation-evidence");
 if(body.action==="negotiation-list"){
   const {data,error}=await rows.select("id,kind,title,due,created_at").eq("opportunity_id",d.id).order("created_at",{ascending:false});
   return error?empty(503):json({entries:data});
 }
 if(body.action==="negotiation-open"){
   if(typeof d.entry!=="string"||!uuid.test(d.entry))return empty(400);
   const {data,error}=await rows.select("id,title").eq("id",d.entry).eq("opportunity_id",d.id).eq("kind","evidence").maybeSingle();
   if(error)return empty(503);
   if(!data)return empty(404);
   const signed=await bucket.createSignedUrl(d.id+"/"+data.id,60,{download:data.title});
   return signed.error?empty(503):json({url:signed.data.signedUrl});
 }
 const id=crypto.randomUUID();
 const title=typeof d.title==="string"?d.title.trim():"";
 if(!title||title.length>1000)return bad("Informe uma descrição válida.");
 if(body.action==="negotiation-followup"){
   if(typeof d.due!=="string"||!date(d.due))return bad("Data de retorno inválida.");
   const result=await rows.insert({id,opportunity_id:d.id,created_by:user,kind:"followup",title,due:d.due||null});
   return result.error?empty(503):json({saved:true});
 }
 const signatures={"application/pdf":[37,80,68,70,45],"image/png":[137,80,78,71,13,10,26,10],"image/jpeg":[255,216,255]};
 const signature=Object.hasOwn(signatures,d.mime)?signatures[d.mime]:null;
 if(!signature||title.length>180||/[\\/\x00-\x1F]/.test(title)||typeof d.base64!=="string")return bad("Use um PDF, PNG ou JPG válido.");
 let bytes;
 try{bytes=Uint8Array.from(atob(d.base64),x=>x.charCodeAt(0));}catch{return empty(400);}
 if(bytes.length>5242880)return empty(413);
 if(!signature.every((value,index)=>bytes[index]===value))return bad("O conteúdo do arquivo não corresponde ao formato informado.");
 const path=d.id+"/"+id;
 const uploaded=await bucket.upload(path,bytes,{contentType:d.mime,upsert:false});
 if(uploaded.error)return empty(503);
 const saved=await rows.insert({id,opportunity_id:d.id,created_by:user,kind:"evidence",title,mime:d.mime});
 if(saved.error){await bucket.remove([path]);return empty(503);}
 return json({saved:true});
}
Deno.serve(async request => {
  if (request.headers.get("Origin") !== origin) return empty(403);
  if (request.method === "OPTIONS") return empty(204);
  if (request.method !== "POST") return empty(405);
  const authorization = request.headers.get("Authorization") ?? "";
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(authorization);
  if (!match) return empty(401);
  try {
    const url=Deno.env.get("SUPABASE_URL");
    const access=await fetch(url+"/functions/v1/portal-v7",{
      method:"POST",headers:{Origin:origin,Authorization:authorization,"Content-Type":"application/json"},
      body:JSON.stringify({action:"module-access",screen:"portfolio"}),redirect:"error",signal:AbortSignal.timeout(10000)
    });
    if (access.status!==204) return empty([401,403].includes(access.status)?access.status:503);
    const raw=await request.text();
    if(raw.length>7000000)return empty(413);
    let body;
    try{body=JSON.parse(raw)}catch{return empty(400)}
    if(!body||!["list","save","quotes-list","quotes-save","negotiation-list","negotiation-open","negotiation-followup","negotiation-upload",...accountActions].includes(body.action))return empty(400);
    const db=createClient(url,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),{auth:{persistSession:false,autoRefreshToken:false}});
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(match[1]))),b=>b.toString(16).padStart(2,"0")).join("");
    const grant=await db.rpc("portal_v7_authorize_module",{p_digest:digest,p_module:"contracts"}).maybeSingle();
    if(grant.error)return empty(503);
    const canWrite=Boolean(grant.data);
    const managerGrant=await db.rpc("portal_v7_authorize_module",{p_digest:digest,p_module:"users"}).maybeSingle();
    const canManage=Boolean(managerGrant.data);
    if(body.action==="list"){
      const [companies,deals,accounts]=await Promise.all([
        readRows(db,"mn_pipeline_homologacao_companies","id,name"),
        readRows(db,"mn_crm_opportunities",selection),
        readRows(db,"mn_crm_account_dashboard","company_id,source_lead_id,source_company_name,company_name,cnpj,commercial_status,account_status,has_contract,contract_document_count,latest_contract_year,funnel_stage,commercial_potential,segment,additional_segments,likely_application,palm_derivatives_status,purchase_size,state_registration,address,postal_code,municipality,state,phones,contacts,contact_area,emails,website,next_action,registration_pending,service_evidence,activity_description,financial_value,financial_value_nature,last_due_date,cross_match,source_lineage,public_registry_source,match_confidence,source_workbook,registered_trade_name,registry_status","company_id")
      ]);
      companies.sort((a,b)=>a.name.localeCompare(b.name,"pt-BR"));
      accounts.sort((a,b)=>a.company_name.localeCompare(b.company_name,"pt-BR"));
      const intelligence=await buildIntelligence(db,accounts,deals,canManage);
      return json({companies,accounts:intelligence.accounts,deals:intelligence.deals,canWrite,intelligence:{accountRecords:intelligence.accountRecords,lifecycleEvents:intelligence.lifecycleEvents,opportunityIntelligence:intelligence.opportunityIntelligence,rules:intelligence.rules,duplicateCandidates:intelligence.duplicateCandidates,recommendations:intelligence.recommendations,metrics:intelligence.metrics,canManageSettings:canManage}});
    }
    if(body.action==="intelligence-rules-preview"){
      if(!canManage)return empty(403);if(raw.length>100000||!validRules(body.rules))return bad("Regras inválidas para simulação.");
      const [current,deals,opportunities,companies]=await Promise.all([db.from("mn_crm_intelligence_rules").select("version").eq("is_active",true).maybeSingle(),readRows(db,"mn_crm_opportunity_intelligence","opportunity_id,factors","opportunity_id"),db.from("mn_crm_opportunities").select("id",{count:"exact",head:true}),db.from("mn_crm_account_dashboard").select("company_id",{count:"exact",head:true})]);
      if(current.error||opportunities.error||companies.error)return empty(503);
      const counts={hot:0,warm:0,cold:0,unknown:Math.max(0,opportunities.count-deals.length)};for(const item of deals){const score=leadScore(normalizedFactors(item.factors,body.rules.leadScoring.weights),body.rules);counts[({top:"hot",middle:"warm",low:"cold",unknown:"unknown"})[score.classification]]++;}
      return json({current_version:current.data?.version||0,preview_version:(current.data?.version||0)+1,opportunity_temperature:counts,account_count:companies.count,warning:"A simulação não altera a base; regras só entram em vigor após salvar."});
    }
    if(body.action==="intelligence-rules-save"){
      if(!canManage)return empty(403);if(raw.length>100000)return empty(413);return await saveRules(db,body,managerGrant.data.user_id);
    }
    if(!canWrite)return empty(403);
    if(body.action.startsWith("negotiation-"))return await negotiation(db,body,grant.data.user_id);
    if(accountActions.has(body.action)){
      if(raw.length>120000)return empty(413);
      if(body.action==="account-profile-save")return await accountProfileSave(db,body,grant.data.user_id);
      if(body.action==="account-record-save")return await accountRecordSave(db,body,grant.data.user_id);
      if(body.action==="account-record-archive")return await accountRecordArchive(db,body,grant.data.user_id);
      if(body.action==="opportunity-intelligence-save")return await opportunityIntelligenceSave(db,body,grant.data.user_id);
      if(body.action==="lifecycle-change")return await accountProfileSave(db,{...body,profile:{lifecycle_override:body.stage,lifecycle_override_reason:body.reason,disqualification_evidence:body.evidence}},grant.data.user_id);
      if(body.action==="connect-task-create")return await createConnectTask(db,body,grant.data.user_id);
    }
    if(raw.length>12000)return empty(413);
    if(body.action.startsWith("quotes-"))return await quotes(db,body,grant.data.user_id);
    const d=body.deal;
    if(!d||typeof d!=="object"||!stages.includes(d.stage)||!Number.isSafeInteger(d.company_id)||
      typeof d.product!=="string"||!d.product.trim()||d.product.length>100||
      typeof d.owner!=="string"||!d.owner.trim()||d.owner.length>80||
      typeof d.value!=="number"||!Number.isFinite(d.value)||d.value<0||d.value>999999999999)return empty(400);
    const details={};
    for(const [field,limit] of Object.entries(limits)){
      if(typeof d[field]!=="string"||d[field].length>limit)return empty(400);
      details[field]=d[field].trim();
    }
    if(!date(details.due)||!date(details.forecast)||!["","Continuação","Avanço confirmado"].includes(details.outcome))return empty(400);
    let previous=null;
    const id=d.id;
    if(!uuid.test(id))return empty(400);
    if(d.version!==null){
      if(!Number.isSafeInteger(d.version)||d.version<1)return empty(400);
      const result=await db.from("mn_crm_opportunities").select("stage,history,version").eq("id",id).maybeSingle();
      if(result.error)return empty(503);
      if(!result.data)return empty(404);
      previous=result.data;
      if(previous.version!==d.version)return empty(409);
    }
    const nextIndex=stages.indexOf(d.stage);
    const moved=d.stage!==previous?.stage;
    if(nextIndex>=5&&!details.evidence)return bad("Registre a evidência de ganho ou o motivo da perda.");
    const history=[...(previous?.history??[]),{
      stage:moved?d.stage:null,date:today(),
      label:(moved?d.stage:details.outcome||"Registro atualizado")+(details.evidence?" · "+details.evidence:""),
      actor:grant.data.user_id,issuer:grant.data.issuer,at:new Date().toISOString(),from:previous?.stage??null
    }];
    const fields={company_id:d.company_id,product:d.product.trim(),owner:d.owner.trim(),value:d.value,stage:d.stage,
      details,history,version:(previous?.version??0)+1,updated_at:new Date().toISOString()};
    const save=await (previous?
      db.from("mn_crm_opportunities").update(fields).eq("id",id).eq("version",d.version):
      db.from("mn_crm_opportunities").insert({id,...fields})).select(selection).maybeSingle();
    if(save.error?.code==="23503")return bad("Selecione uma empresa da carteira.");
    if(save.error?.code==="23505")return empty(409);
    if(save.error)return empty(503);
    if(!save.data)return empty(409);
    return json({deal:forClient(save.data)});
  } catch { return empty(503); }
});

