import { createClient } from "npm:@supabase/supabase-js@2.49.4";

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
    if(!body||!["list","save","quotes-list","quotes-save","negotiation-list","negotiation-open","negotiation-followup","negotiation-upload"].includes(body.action))return empty(400);
    const db=createClient(url,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),{auth:{persistSession:false,autoRefreshToken:false}});
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(match[1]))),b=>b.toString(16).padStart(2,"0")).join("");
    const grant=await db.rpc("portal_v7_authorize_module",{p_digest:digest,p_module:"contracts"}).maybeSingle();
    if(grant.error)return empty(503);
    const canWrite=Boolean(grant.data);
    if(body.action==="list"){
      const [companies,deals,accounts]=await Promise.all([
        readRows(db,"mn_pipeline_homologacao_companies","id,name"),
        readRows(db,"mn_crm_opportunities",selection),
        readRows(db,"mn_crm_account_dashboard","company_id,source_lead_id,source_company_name,company_name,cnpj,commercial_status,account_status,has_contract,contract_document_count,latest_contract_year,funnel_stage,commercial_potential,segment,additional_segments,likely_application,palm_derivatives_status,purchase_size,state_registration,address,postal_code,municipality,state,phones,contacts,contact_area,emails,website,next_action,registration_pending,service_evidence,activity_description,financial_value,financial_value_nature,last_due_date,cross_match,source_lineage,public_registry_source,match_confidence,source_workbook,registered_trade_name,registry_status","company_id")
      ]);
      companies.sort((a,b)=>a.name.localeCompare(b.name,"pt-BR"));
      accounts.sort((a,b)=>a.company_name.localeCompare(b.company_name,"pt-BR"));
      return json({companies,accounts,deals:deals.map(forClient),canWrite});
    }
    if(!canWrite)return empty(403);
    if(body.action.startsWith("negotiation-"))return await negotiation(db,body,grant.data.user_id);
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

