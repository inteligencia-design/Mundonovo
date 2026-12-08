import {createClient} from "npm:@supabase/supabase-js@2.49.4";
import JSZip from "npm:jszip@3.10.1";
import extenso from "npm:extenso@3.0.0";
const url=Deno.env.get("SUPABASE_URL"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),anon=Deno.env.get("SUPABASE_ANON_KEY");
const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
const origin="https://inteligencia-design.github.io";
const h={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST,OPTIONS","Access-Control-Allow-Headers":"authorization,content-type,apikey","Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin"};
const out=(status,data)=>Response.json(data,{status,headers:h});
const clean=(x,n=300)=>String(x??"").replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim().slice(0,n);
const esc=x=>String(x).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;");
const plain=x=>[...x.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map(m=>m[1]).join("").replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").trim();
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const number=(n,dec=3)=>new Intl.NumberFormat("pt-BR",{maximumFractionDigits:dec}).format(n);
const amount=(n,c)=>new Intl.NumberFormat("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2}).format(n)+" "+c;
const decimalAmount=new Intl.NumberFormat("en-US",{useGrouping:false,minimumFractionDigits:2,maximumFractionDigits:2});
function amountWithWords(n,currency){
 const words=extenso(decimalAmount.format(n),{mode:"currency",locale:"br",currency:{code:currency}});
 return amount(n,currency)+" ("+words+")";
}
const months=["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
function todayInBrazil(now=new Date()){
 const parts=new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
 const get=type=>parts.find(part=>part.type===type)?.value;
 return [get("year"),get("month"),get("day")].join("-");
}
function printedDate(s){const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s);if(!m||!months[Number(m[2])-1]||new Date(s+"T12:00:00Z").toISOString().slice(0,10)!==s)throw Error("Data de emissão inválida");return Number(m[3])+" de "+months[Number(m[2])-1]+" de "+m[1]}
function check(b){
 const v={model_id:clean(b.model_id,40),operation:clean(b.operation,15),name:clean(b.name,200),tax_id:clean(b.tax_id,35),email:clean(b.email,180),address:clean(b.address,450),state_registration:clean(b.state_registration,75),representative:clean(b.representative,180),representative_cpf:clean(b.representative_cpf,40),product:clean(b.product,20),other:clean(b.other,150),quantity:b.quantity===''||b.quantity===undefined||b.quantity===null?null:Number(b.quantity),unit_price:b.unit_price===''||b.unit_price===undefined||b.unit_price===null?null:Number(b.unit_price),net_price:null,currency:clean(b.currency,6),issue_date:clean(b.issue_date,12)||todayInBrazil(),delivery:clean(b.delivery,250),payment:clean(b.payment,250),payment_method:clean(b.payment_method,150),location:clean(b.location,150),tax_treatment:clean(b.tax_treatment,600),reference:clean(b.reference,70),notes:clean(b.notes,1700)};
 if(!uuid.test(v.model_id))throw Error("Selecione o modelo Word");
 if(v.operation!=="sale")throw Error("Os modelos disponíveis são de VENDA. Selecione Venda");
 if(!v.product)throw Error("Selecione um produto para encontrar o modelo Word correspondente");
 if(v.quantity!==null&&(!Number.isFinite(v.quantity)||v.quantity<=0||v.quantity>1e8))throw Error("Quantidade inválida: informe um número positivo ou deixe pendente");
 if(v.unit_price!==null&&(!Number.isFinite(v.unit_price)||v.unit_price<=0||v.unit_price>1e5))throw Error("Preço inválido: informe um número positivo ou deixe pendente");
 v.net_price=v.unit_price===null?null:Math.round((v.unit_price*0.96+Number.EPSILON)*100)/100;
 if(!["BRL","USD","EUR"].includes(v.currency))throw Error("Selecione moeda válida");
 if(!["PO","PKO","PKS","PS"].includes(v.product))throw Error("Use um dos produtos vinculados aos modelos: PO, PKO, PKS ou PS");
 if (!v.payment_method && /boleto\s+banc[aá]rio/i.test(v.payment)) v.payment_method="Boleto bancário";
 if(v.issue_date)printedDate(v.issue_date);return v;
}
function paragraphString(t){return '<w:p><w:pPr><w:spacing w:after="160"/></w:pPr><w:r><w:rPr><w:sz w:val="22"/></w:rPr><w:t xml:space="preserve">'+esc(t)+'</w:t></w:r></w:p>'}
// O Word exige que cada item da cláusula seja um w:p separado.
// Preserva os estilos do modelo, sem introduzir página de resumo.
function separateClauseParagraph(block,text,heading=false){
 const originalProps=block.match(/<w:pPr(?:\s[^>]*)?>[\s\S]*?<\/w:pPr>/)?.[0]||"<w:pPr></w:pPr>";
 const pPr=originalProps.replace(/<w:spacing\b[^>]*\/>/g,"").replace("</w:pPr>",'<w:spacing w:before="0" w:after="'+(heading?"100":"140")+'"/></w:pPr>');
 const originalRunProps=block.match(/<w:rPr(?:\s[^>]*)?>[\s\S]*?<\/w:rPr>/)?.[0]||"<w:rPr></w:rPr>";
 const runProps=originalRunProps.replace(/<w:b(?:\s[^>]*)?\/>/g,"").replace(/<w:bCs(?:\s[^>]*)?\/>/g,"").replace("</w:rPr>",(heading?'<w:b w:val="1"/>':'<w:b w:val="0"/>')+"</w:rPr>");
 return "<w:p>"+pPr+"<w:r>"+runProps+'<w:t xml:space="preserve">'+esc(text)+"</w:t></w:r></w:p>";
}
function splitClauseText(block,text,markers){
 const result=[];
 let remaining=text;
 for(let k=markers.length-1;k>=0;k--){
   const marker=" "+markers[k];
   const at=remaining.lastIndexOf(marker);
   if(at<0)throw Error("Não foi possível separar a numeração "+markers[k]+" do modelo");
   result.unshift(remaining.slice(at+1).trim());
   remaining=remaining.slice(0,at);
 }
 result.unshift(remaining.trim());
 return result.map((x,i)=>separateClauseParagraph(block,x,i===0&&/^CLÁUSULA /i.test(x))).join("");
}
function replaceModel(original,v,model){
 const path=model.storage_path;
 const kind=/RBDPO\.docx$/i.test(path)?"PO":/RBDKO\.docx$/i.test(path)?"PKO":/RBDPKS\.docx$/i.test(path)?"PKS":/-\s*RBDPS\.docx$/i.test(path)?"PS":null;
 if(!kind)throw Error("Escolha um modelo específico F.COM.02 (PO, PKO, PKS ou PS) para gerar o contrato preenchido");
 if(kind!==v.product)throw Error("O modelo Word é para "+kind+", mas o produto informado é "+v.product+". Corrija antes de baixar");
 const warnings=[];
 for(const [key,label] of [["name","Razão social do comprador"],["tax_id","CNPJ/documento fiscal"],["address","Endereço"],["email","E-mail"],["state_registration","Inscrição estadual"],["representative","Representante legal"],["issue_date","Data de emissão"],["reference","Número do contrato"],["delivery","Prazo de entrega"],["payment","Pagamento"],["location","Modalidade de entrega"]])if(!v[key])warnings.push(label+" pendente");
 if(v.quantity===null)warnings.push("Quantidade pendente");
 if(v.unit_price===null)warnings.push("Preço bruto/kg pendente");
 if(v.net_price===null)warnings.push("Preço NET/kg pendente");
 if(!v.tax_treatment)warnings.push("Confirmar ICMS e condições tributárias");
 warnings.push("Confirmar cláusulas jurídicas");
 if(!model.approved)warnings.push("Modelo ainda não homologado; proibido enviar para assinatura");
 const pending=v=>v||"[PENDENTE DE CONFERÊNCIA]";
 let index=0,replaced=0;
 const result=original.replace(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g,function(block){
  const old=plain(block);if(!old)return block;
  const n=index++;let next=null;
  if(n===1&&/^CONTRATO N/i.test(old))next="CONTRATO Nº "+pending(v.reference);
  if(n===5&&/^COMPRADOR:/i.test(old))next="COMPRADOR: "+pending(v.name)+", pessoa jurídica estabelecida em "+pending(v.address)+", CNPJ/documento fiscal "+pending(v.tax_id)+", inscrição estadual "+pending(v.state_registration)+", e-mail "+pending(v.email)+", representada por "+pending(v.representative)+(v.representative_cpf?", CPF "+v.representative_cpf:"")+", doravante denominada COMPRADOR.";
  if(n===13&&/toneladas métricas/i.test(old))next=v.quantity===null?"[QUANTIDADE PENDENTE DE CONFERÊNCIA]":number(v.quantity/1000,4)+" toneladas métricas (total: "+number(v.quantity)+" kg)";
  if(n===20&&/Preço unitário bruto/i.test(old))next="CLÁUSULA 3 – PREÇO E FATURAMENTO 3.1. Preço unitário bruto: "+(v.unit_price===null?"[PREÇO BRUTO PENDENTE]":amountWithWords(v.unit_price,v.currency))+" por kg.";
  if(n===21&&/Valor total estimado bruto/i.test(old))next="3.2. Preço NET: "+(v.net_price===null?"[PENDENTE DE CONFERÊNCIA]":amountWithWords(v.net_price,v.currency))+" por kg. 3.3. Valor total estimado bruto da operação: "+(v.quantity===null||v.unit_price===null?"[VALOR BRUTO PENDENTE]":amountWithWords(v.quantity*v.unit_price,v.currency))+".";
  if(n===22&&/ICMS/i.test(old)){
   const tax=v.tax_treatment||"[SUJEITOS À CONFERÊNCIA PELA CONTROLADORIA ANTES DA ASSINATURA]";
   next="3.4. Alíquota de ICMS, incidência e tratamento fiscal: "+tax+(/[.!?]$/.test(tax)?"":".");
  }
  if(n===23&&/CONDIÇÕES DE PAGAMENTO/i.test(old)){
   const suffix=/4\.3\.\s*([\s\S]+)$/.exec(old);
   if(!suffix)throw Error("Modelo sem cláusula de mora 4.3");
   next="CLÁUSULA 4 – CONDIÇÕES DE PAGAMENTO 4.1. Condições de pagamento: "+pending(v.payment)+". 4.2. Forma de pagamento: "+(v.payment_method||"[CONFERIR COM O FINANCEIRO]")+". 4.3. "+suffix[1];
  }
  if(n===27&&/6\.1\.1\./.test(old)){
   const parts=/^([\s\S]*?)6\.1\.1\.\s*([\s\S]*)$/.exec(old);
   if(!parts)throw Error("Modelo sem cláusula de entrega 6.1.1");
   const clause="6.1.1. A previsão de entrega/disponibilização desta operação é "+pending(v.delivery)+". A confirmação comercial e jurídica desse prazo é obrigatória antes da assinatura, permanecendo as demais disposições da Cláusula 6.1.";
   replaced++;
   return separateClauseParagraph(block,parts[1].trim())+separateClauseParagraph(block,clause);
  }
  if(n===28&&/^Modalidade:/i.test(old))next="Modalidade de entrega: "+pending(v.location);
  if(n===46&&/Maringá\/PR,/i.test(old))next="Maringá/PR, "+(v.issue_date?printedDate(v.issue_date):"[DATA DE EMISSÃO PENDENTE]")+".";
  if(n===48&&old.length>3)next="Patricia Pepato Camara";
  if(n===50&&old.length>3)next=pending(v.name);
  if(n===51&&old.length>3)next="Representante: "+pending(v.representative);
  if(next===null)return block;
  // Evita título, preço, pagamento e multa aglomerados em um único parágrafo.
  if(n===20||n===21||n===23){
   const markers=n===20?["3.1."]:n===21?["3.3."]:["4.1.","4.2.","4.3."];
   const paragraphs=splitClauseText(block,next,markers);
   replaced++;
   return paragraphs;
  }
  let first=true;
  const newer=block.replace(/(<w:t(?:\s[^>]*)?>)[\s\S]*?<\/w:t>/g,(_,start)=>{
   if(first){first=false;return start+esc(next)+"</w:t>"}return start+"</w:t>";
  });
  if(first)throw Error("Campo Word sem parte editável");
  replaced++;return newer;
 });
 if(replaced!==13)throw Error("A estrutura deste modelo é diferente do esperado. Não geramos o contrato para evitar dados incorretos");
 const searchable=[...result.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)].map(x=>plain(x[0])).join(" ");
 const clientName=v.name.toUpperCase();
 const staleNames=["PROPALMA ATACADISTA","DEKEL AGRO INDUSTRIA"];
 if(staleNames.some(legacy=>searchable.toUpperCase().includes(legacy)&&!clientName.includes(legacy)))
   throw Error("O modelo ainda contém identificação de comprador anterior. Solicite revisão");
 const buyerText=searchable.split("COMPRADOR: ")[1]?.split("doravante denominada COMPRADOR.")[0];
 if(!buyerText||!buyerText.includes(pending(v.name))||!buyerText.includes(pending(v.tax_id)))
   throw Error("O comprador não foi substituído corretamente no contrato");
 if(!searchable.includes("CLÁUSULA 15"))throw Error("O documento não contém todas as cláusulas originais");
 // Sem folha de rosto: o documento começa diretamente no contrato original.
 // Os dados pendentes continuam marcados nas cláusulas, e os alertas retornam
 // separadamente à interface de conferência.
 return {document:result,warnings,replaced};
}
async function produce(v){
 const found=await db.from("contract_templates").select("id,name,version,approved,storage_path").eq("id",v.model_id).maybeSingle();
 const row=found.data;
 if(found.error||!row||typeof row.storage_path!=="string"||!row.storage_path.startsWith("historico/")||!row.storage_path.toLowerCase().endsWith(".docx"))throw Error("Modelo Word não cadastrado");
 const download=await db.storage.from("contract-private").download(row.storage_path);
 if(download.error||!download.data)throw Error("Arquivo original indisponível");
 const data=new Uint8Array(await download.data.arrayBuffer());
 if(data.length>10_000_000||data.length<5000)throw Error("Modelo muito grande ou inválido");
 const zip=await JSZip.loadAsync(data);
 const original=await zip.file("word/document.xml")?.async("string");
 if(!original)throw Error("O modelo não contém Word editável");
 const prepared=replaceModel(original,v,row);
 zip.file("word/document.xml",prepared.document);
 const bytes=await zip.generateAsync({type:"uint8array",compression:"DEFLATE",compressionOptions:{level:6}});
 const tested=await JSZip.loadAsync(bytes);
 if(!(await tested.file("word/document.xml")?.async("string"))?.includes(esc(v.name)))throw Error("Arquivo Word não passou na verificação");
 return {bytes,name:"MINUTA-CONFERENCIA-"+(v.reference||"SEM-REFERENCIA").replace(/[^A-Za-z0-9_-]/g,"-").slice(0,32)+"-"+v.product+".docx",warnings:prepared.warnings,approved:row.approved,model:row.name,changed:prepared.replaced,xml:prepared.document};
}
function base64(bytes){let out="";for(let i=0;i<bytes.length;i+=32768)out+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(out)}
const reviewTable="mn_contract_word_review";
const reviewColumns="id,request_id,contract_number,buyer_name,product,issue_date,filename,status,created_at,reviewed_at";
const wordType="application/vnd.openxmlformats-officedocument.wordprocessingml.document";
async function storedWord(row){
 const download=await db.storage.from("contract-private").download(row.storage_path);
 if(download.error||!download.data)throw Error("O Word arquivado está indisponível");
 return {document_base64:base64(new Uint8Array(await download.data.arrayBuffer())),filename:row.filename,
  contract_number:row.contract_number,review_id:row.id,review_only:true,warnings:row.warnings||[],source_template:row.template_name};
}
async function requestReview(owner,requestId){
 const result=await db.from(reviewTable).select("*").eq("owner_id",owner).eq("request_id",requestId).maybeSingle();
 if(result.error)throw Error("Não foi possível consultar a minuta");
 return result.data;
}
async function fingerprint(fields){
 const input=new TextEncoder().encode(JSON.stringify({...fields,reference:undefined}));
 const digest=await crypto.subtle.digest("SHA-256",input);
 return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
}
Deno.serve(async req=>{
 if(req.headers.get("Origin")&&req.headers.get("Origin")!==origin)return out(403,{error:"Origem inválida"});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:h});
 if(req.method!=="POST")return out(405,{error:"Método inválido"});
 if(Number(req.headers.get("Content-Length")||0)>10000)return out(413,{error:"Campos muito extensos"});
 let body;try{body=await req.json()}catch{return out(400,{error:"JSON inválido"})}
 if(body?.action==="self-test"){
  const input=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.get("Authorization")||"")?.[1];
  if(!input)return out(403,{error:"Não autorizado"});
  const cfg=await db.from("mn_portal_v7_verifier_config").select("secret").eq("id",1).maybeSingle();
  if(cfg.error||input!==cfg.data?.secret)return out(403,{error:"Não autorizado"});
  const models=[
   ["PO","79c06cc2-6059-40c2-b755-494992cac79a"],
   ["PKO","359559ed-213e-4b8b-8a7b-25cae2dedde4"],
   ["PKS","94a55be3-42bb-4b5e-acac-5a65541ded52"],
   ["PS","153f18ba-db01-488a-9609-d6ee8f9bad6e"]
  ];
  const checks=[];
  for(const [product,model_id] of models){
   try{
    const v=check({model_id,operation:"sale",name:"EMPRESA TESTE "+product+" LTDA",tax_id:"00.000.000/0001-00",address:"Rua Exemplo, 123",product,quantity:200000,unit_price:7.58,net_price:999.99,currency:"BRL",issue_date:"2026-11-30",reference:"TEST-"+product+"-2026",delivery:"30 dias",payment:"14/21/28/35/42/49 · Boleto Bancário",location:"FOB",tax_treatment:"ICMS de 12% sobre a base prevista."});
    const res=await produce(v);
    const items=[...res.xml.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)].map(x=>plain(x[0]));
    const separate=items.some(x=>x==="CLÁUSULA 3 – PREÇO E FATURAMENTO")&&items.some(x=>x.startsWith("3.1. Preço unitário bruto:"))&&items.some(x=>x.startsWith("3.2. Preço NET:"))&&items.some(x=>x.startsWith("3.3. Valor total estimado"))&&items.some(x=>x==="CLÁUSULA 4 – CONDIÇÕES DE PAGAMENTO")&&items.some(x=>x.startsWith("4.1. Condições de pagamento:"))&&items.some(x=>x.startsWith("4.2. Forma de pagamento:"))&&items.some(x=>x.startsWith("4.3. Em caso de atraso"));
    const ok=res.changed===13&&res.bytes[0]===0x50&&res.bytes[1]===0x4b&&res.xml.includes("7,58 BRL (sete reais e cinquenta e oito centavos)")&&res.xml.includes("7,28 BRL (sete reais e vinte e oito centavos)")&&res.xml.includes("1.516.000,00 BRL (um milhão quinhentos e dezesseis mil reais)")&&!res.xml.includes("MUNDO NOVO TRADE — CONTRATO COMPLETO PARA CONFERÊNCIA")&&plain(res.xml.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/)?.[0]||"")==="CONTRATO DE VENDA"&&separate
     &&items.some(x=>x==="4.2. Forma de pagamento: Boleto bancário.")
     &&items.some(x=>x.startsWith("6.1.1. A previsão de entrega/disponibilização desta operação é 30 dias."))
     &&items.includes("Patricia Pepato Camara")
     &&items.includes("Maringá/PR, 30 de novembro de 2026.")
     &&items.includes("3.4. Alíquota de ICMS, incidência e tratamento fiscal: ICMS de 12% sobre a base prevista.")
     &&!res.warnings.includes("Confirmar ICMS e condições tributárias")
     &&!items.some(x=>x.startsWith("COMPRADOR:")&&x.includes(", CPF "))
     &&!res.warnings.some(x=>x.startsWith("CPF"));
    checks.push({product,ok,changed:res.changed,size:res.bytes.length,review_only:true,warnings:res.warnings.length});
   }catch(e){checks.push({product,ok:false,error:e instanceof Error?e.message:"Erro"});}
  }

  try{
   const pending=check({model_id:"79c06cc2-6059-40c2-b755-494992cac79a",operation:"sale",product:"PO",quantity:"",unit_price:"",currency:"BRL",issue_date:"",reference:"",delivery:"",payment:"",location:"",name:"",tax_id:"",address:""});
   const draft=await produce(pending);
   const doc=await JSZip.loadAsync(draft.bytes);
   const full=await doc.file("word/document.xml")?.async("string");
   checks.push({product:"PO - campos pendentes",ok:draft.changed===13&&!!full?.includes("[PENDENTE DE CONFERÊNCIA]")&&draft.bytes[0]===0x50,warnings:draft.warnings.length,review_only:true,size:draft.bytes.length});
  }catch(e){checks.push({product:"PO - campos pendentes",ok:false,error:e instanceof Error?e.message:"Falha"})}
  try{
   const v=check({model_id:"359559ed-213e-4b8b-8a7b-25cae2dedde4",
     operation:"sale",name:"PROPALMA ATACADISTA — TESTE DE REGRESSÃO",
     tax_id:"00.000.000/0001-00",address:"Endereço fictício para teste",
     product:"PKO",quantity:100000,unit_price:12.30,currency:"BRL",
     payment:"7 dias",issue_date:"2026-11-30",reference:"QA-EXISTING-PARTNER"});
   const res=await produce(v);
   checks.push({product:"PKO - comprador com nome igual ao do histórico",
     ok:res.changed===13&&res.xml.includes("PROPALMA ATACADISTA — TESTE DE REGRESSÃO")&&res.bytes[0]===80,
     review_only:true,size:res.bytes.length});
  }catch(e){checks.push({product:"PKO - comprador com nome igual ao do histórico",
     ok:false,error:e instanceof Error?e.message:"Falha"});}
  return out(checks.every(x=>x.ok)?200:422,{ok:checks.every(x=>x.ok),checks});
 }

 if(!["generate","list","next-number","review-list","review-download","review-decide"].includes(body?.action))return out(400,{error:"Ação inválida"});
 const jwt=/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(req.headers.get("Authorization")||"")?.[1];
 if(!jwt||jwt.length>8192)return out(401,{error:"Faça login em Contratos"});
 try{
  const u=await db.auth.getUser(jwt);
  if(u.error||!u.data.user)return out(401,{error:"Sessão não reconhecida"});
  const encoded=jwt.split(".")[1].replace(/-/g,"+").replace(/_/g,"/");
  const claims=JSON.parse(atob(encoded.padEnd(Math.ceil(encoded.length/4)*4,"=")));
  const uid=u.data.user.id,sid=claims.session_id;
  if(claims.sub!==uid||claims.aal!=="aal2"||!uuid.test(sid||""))return out(403,{error:"Confirme o Google Authenticator"});
  const [member,live,approval]=await Promise.all([
   db.from("contract_members").select("user_id,role").eq("user_id",uid).eq("active",true).maybeSingle(),
   db.rpc("contract_live_session",{p_user:uid,p_session:sid}),
   db.rpc("mn_contract_stepup_approved",{p_user:uid,p_session:sid})
  ]);
  if(member.error||!member.data||live.error||live.data!==true||approval.error||approval.data!==true)return out(403,{error:"Acesso a Contratos não autorizado"});
  if(body.action==="list"){
   const listed=await db.from("contract_templates").select("id,name,version,approved,storage_path").order("name",{ascending:true});
   if(listed.error)return out(503,{error:"Não foi possível consultar os modelos para conferência"});
   const models=(listed.data||[]).filter(x=>typeof x.storage_path==="string"&&/RBD(?:PO|KO|PKS|PS)\.docx$/i.test(x.storage_path)).map(x=>({id:x.id,name:x.name,version:x.version,approved:x.approved}));
   return out(200,{models,review_only:true});
  }
  if(body.action.startsWith("review-")){
   const canReviewAll=["admin","director"].includes(member.data.role);
   if(body.action==="review-list"){
    const page=body.page??0;
    if(!Number.isSafeInteger(page)||page<0||page>10000)return out(400,{error:"Página inválida"});
    let rows=db.from(reviewTable).select(reviewColumns,{count:"exact"});
    if(!canReviewAll)rows=rows.eq("owner_id",uid);
    const result=await rows.order("created_at",{ascending:false}).order("id",{ascending:false}).range(page*20,page*20+19);
    if(result.error)return out(503,{error:"Não foi possível carregar a tabela de minutas"});
    return out(200,{reviews:result.data,total:result.count});
   }
   if(!uuid.test(body.review_id||""))return out(400,{error:"Minuta inválida"});
   if(body.action==="review-decide"){
    if(!["approved","rejected"].includes(body.status))return out(400,{error:"Decisão inválida"});
    const decision=await db.rpc("mn_contract_word_review_decide",{p_actor:uid,p_id:body.review_id,p_status:body.status});
    if(decision.error)return out(409,{error:"Não foi possível registrar a decisão. Atualize a tabela para conferir o status da minuta"});
    return out(200,{status:decision.data});
   }
   let rows=db.from(reviewTable).select("id,filename,storage_path,contract_number,warnings,template_name,status").eq("id",body.review_id);
   if(!canReviewAll)rows=rows.eq("owner_id",uid);
   const stored=await rows.maybeSingle();
   if(stored.error||!stored.data)return out(404,{error:"Minuta indisponível"});
   const result=await storedWord(stored.data);
   if(stored.data.status==="rejected")result.filename="REPROVADA-"+result.filename;
   return out(200,result);
  }
  const v=body.action==="next-number"?body:check(body);
  const requestId=body.number_request_id||(body.action==="generate"?crypto.randomUUID():"");
  if(!clean(v.name,200)||!uuid.test(requestId))
   throw Error("Informe o fornecedor ou parceiro e o produto para numerar o contrato");
  const submitted=body.action==="generate"?await fingerprint(v):"";
  const previous=body.action==="generate"?await requestReview(uid,requestId):null;
  if(previous){
   if(previous.status==="rejected")return out(409,{error:"A minuta foi reprovada. Gere uma nova minuta"});
   if(previous.fingerprint!==submitted)return out(409,{error:"Os dados da minuta mudaram. Consulte a tabela e gere uma nova minuta"});
   return out(200,await storedWord(previous));
  }
  const suppliedDate=clean(v.issue_date,12);
  const issueDate=suppliedDate||todayInBrazil();
  printedDate(issueDate);
  const year=Number(issueDate.slice(0,4));
  const assigned=await db.rpc("mn_contract_word_number",{
   p_owner:uid,p_request:requestId,p_year:year,
   p_product:v.product,p_reserve:body.action==="generate"
  });
  if(assigned.error||!assigned.data)throw Error("Não foi possível consultar a sequência de contratos");
  if(body.action==="next-number")return out(200,{contract_number:assigned.data});
  v.reference=assigned.data;
  const result=await produce(v);
  const id=crypto.randomUUID();
  const storagePath="minutas/"+uid+"/"+id+".docx";
  const bucket=db.storage.from("contract-private");
  const upload=await bucket.upload(storagePath,result.bytes,{contentType:wordType,upsert:false});
  if(upload.error)throw Error("Não foi possível arquivar o Word");
  const saved=await db.from(reviewTable).insert({
   id,owner_id:uid,request_id:requestId,issue_year:year,product:v.product,
   serial:Number(v.reference.split("-")[0]),contract_number:v.reference,buyer_name:v.name,
   issue_date:issueDate,template_name:result.model,filename:result.name,storage_path:storagePath,
   fingerprint:submitted,warnings:result.warnings
  });
  if(saved.error){
   const existing=await requestReview(uid,requestId);
   if(existing?.storage_path!==storagePath)await bucket.remove([storagePath]);
   if(existing&&existing.fingerprint===submitted&&existing.status!=="rejected")return out(200,await storedWord(existing));
   throw Error("Não foi possível registrar a minuta na tabela");
  }
  return out(200,{document_base64:base64(result.bytes),filename:result.name,contract_number:v.reference,
   review_id:id,review_only:true,source_template:result.model,source_approved:result.approved,warnings:result.warnings});
 }catch(e){console.error("mn-contract-word",e instanceof Error?e.name:"unexpected");return out(422,{error:e instanceof Error?e.message:"Não foi possível gerar o Word"})}
});