import {saveAuthorizedOffer} from "./production-save-adapter.ts";
import {createClient} from "npm:@supabase/supabase-js@2.49.4";
import {payload} from "./snapshot.ts";

const origin="https://inteligencia-design.github.io";
const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"GET, POST, OPTIONS","Access-Control-Allow-Headers":"authorization, content-type","Cache-Control":"private, no-store","Vary":"Origin"};
const response=(status)=>new Response(null,{status,headers});
Deno.serve(async request=>{
 if(request.headers.get("Origin")!==origin)return response(403);
 if(request.method==="OPTIONS")return response(204);
 if(!["GET","POST"].includes(request.method))return response(405);
 const authorization=request.headers.get("Authorization")??"";
 const match=/^Bearer ([A-Za-z0-9_-]{43})$/.exec(authorization);
 if(!match)return response(401);
 try{
  const url=Deno.env.get("SUPABASE_URL");
  const access=await fetch(url+"/functions/v1/portal-v7",{
   method:"POST",headers:{Origin:origin,Authorization:authorization,"Content-Type":"application/json"},
   body:JSON.stringify({action:"module-access",screen:"portfolio"}),redirect:"error",signal:AbortSignal.timeout(10000)
  });
  if(access.status!==204)return response([401,403].includes(access.status)?access.status:503);
  const db=createClient(url!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(match[1]))),byte=>byte.toString(16).padStart(2,"0")).join("");
  const grant=await db.rpc("portal_v7_authorize_module",{p_digest:digest,p_module:"contracts"}).maybeSingle();
  if(grant.error)return response(503);
  if(!grant.data)return response(403);
  if(request.method==="POST"){
   const raw=await request.text();
   if(raw.length>8000)return response(413);
   let body;
   try{body=JSON.parse(raw);}catch{return response(400);}
   const {date,product,changes}=body??{};
   const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo"}).format(new Date());
   if(typeof date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||date<"2026-06-01"||date>today||!["RBDPO","RBDPS","RBDPKO","RBDPKS"].includes(product)||!Array.isArray(changes)||changes.length<1||changes.length>24)return response(422);
   const seen=new Set();
   for(const cell of changes){
    if(!cell||!["ICOF","Golden (GAR)"].includes(cell.supplier)||!["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"].includes(cell.delivery)||!(cell.price===null||(Number.isFinite(cell.price)&&cell.price>0&&cell.price<=1e9)))return response(422);
    const key=cell.supplier+"|"+cell.delivery;
    if(seen.has(key))return response(422);
    seen.add(key);
   }
   const result=await saveAuthorizedOffer(db,body,grant.data.user_id);
   return Response.json(result.body,{status:result.status,headers});
  }
  const query=new URL(request.url).searchParams;
  if(query.get("sync_status")==="1"){
   const date=query.get("date"),product=query.get("product");
   if(!date||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||!["RBDPO","RBDPS","RBDPKO","RBDPKS"].includes(product??""))return response(422);
   const rows=await db.from("mn_offer_graph_outbox").select("id,supplier,delivery,status,last_error").eq("environment","production").eq("quote_date",date).eq("product",product).neq("status","superseded").order("id",{ascending:false}).limit(1000);
   if(rows.error)return response(503);
   const summary={pending:0,verified:0,blocked:0,failed:0,last_error:null as string|null};
   const seen=new Set();
   for(const row of rows.data){
    const key=row.supplier+"|"+row.delivery;if(seen.has(key))continue;seen.add(key);
    if(row.status==="pending"||row.status==="inflight")summary.pending++;
    else if(row.status==="verified")summary.verified++;
    else if(row.status==="blocked")summary.blocked++;
    else if(row.status==="failed")summary.failed++;
    if(!summary.last_error&&row.status!=="verified"&&typeof row.last_error==="string"&&/^[a-z_]{3,70}$/.test(row.last_error))summary.last_error=row.last_error;
   }
   return Response.json(summary,{headers});
  }
  const bytes=Uint8Array.from(atob(payload),value=>value.charCodeAt(0));
  const snapshot=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).json();
  const key=(row)=>row.slice(0,4).join("|");
  const rows=new Map(snapshot.rows.map(row=>[key(row),row]));
  for(let start=0;;start+=500){
   const {data,error}=await db.from("mn_offer_entries").select("quote_date,supplier,product,delivery,price,delivery_year").order("quote_date").order("supplier").order("product").order("delivery").range(start,start+499);
   if(error)return response(503);
   for(const {quote_date,supplier,product,delivery,price,delivery_year} of data){
    const row=[quote_date,supplier,product,delivery,price,null,null,delivery_year];
    if(price===null)rows.delete(key(row));
    else rows.set(key(row),row);
   }
   if(data.length<500)break;
  }
  return Response.json({source:snapshot.source,rows:[...rows.values()]},{headers});
 }catch{return response(503);}
});