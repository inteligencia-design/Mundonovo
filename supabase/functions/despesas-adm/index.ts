const url = Deno.env.get('SUPABASE_URL')!;
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const content = 'id,month,supplier,cnpj,issued,total,purpose,cost_center,responsible,access_key,attachment_name,attachment_type,updated_at';
const centers = ['', 'RH', 'Comercial', 'Controladoria', 'Financeiro', 'ADM Maringá', 'ADM Porto Velho'];
const headers = {
  'Access-Control-Allow-Origin': 'https://inteligencia-design.github.io',
  'Access-Control-Allow-Headers': 'authorization,content-type',
  'Access-Control-Allow-Methods': 'POST,OPTIONS',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};
const json = (value: unknown, status = 200) => Response.json(value, {status, headers});
const monthPattern = /^\d{4}-(?:0[1-9]|1[0-2])-01$/;
const idPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const maxBody = 5_600_000;
type Payload = Record<string, unknown>;

async function db(path: string, body?: unknown, prefer?: string) {
  const response = await fetch(url + '/rest/v1/' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {apikey: key, Authorization: 'Bearer '+key, 'Content-Type': 'application/json',
      ...(prefer ? {Prefer: prefer} : {})},
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new Error('database');
  return response.status === 204 ? null : response.json();
}

async function authorize(authorization: string) {
  const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(authorization)?.[1];
  if (!token) return 401;
  const response = await fetch(url + '/functions/v1/portal-v7', {
    method: 'POST', headers: {Authorization: authorization, 'Content-Type': 'application/json', Origin: headers['Access-Control-Allow-Origin']},
    body: JSON.stringify({action:'menu',screen:'expenses'}),
  });
  if (!response.ok) return response.status === 401 || response.status === 403 ? response.status : 503;
  const {selectedModules} = await response.json();
  if (selectedModules !== null && (!Array.isArray(selectedModules) || !selectedModules.includes('expenses'))) return 403;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
  const [identity] = await db('rpc/portal_v7_authorize_module', {
    p_digest: Array.from(digest, byte => byte.toString(16).padStart(2,'0')).join(''), p_module:'portal',
  });
  if (!identity || !['contracts','pricing'].includes(identity.issuer) || !idPattern.test(identity.user_id)) return 401;
  return identity.issuer+':'+identity.user_id;
}

async function readPayload(request: Request) {
  if (!request.body || Number(request.headers.get('content-length')) > maxBody) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let data = '', total = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBody) {
      await reader.cancel();
      return null;
    }
    data += decoder.decode(value, {stream:true});
  }
  try {
    const result = JSON.parse(data + decoder.decode());
    return result && typeof result === 'object' && !Array.isArray(result) ? result as Payload : null;
  } catch { return null; }
}

const trim = (value: unknown, max: number) => typeof value === 'string' ? value.trim().slice(0,max) : '';
function money(value: unknown) {
  return typeof value === 'string' && /^\d{1,12}(?:\.\d{1,2})?$/.test(value) ? value : null;
}
function validAttachment(type: string, data: string) {
  if (!data || data.length > 5_592_408 || data.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return false;
  const start = atob(data.slice(0,24));
  return (type==='image/png' && start.startsWith('\x89PNG\r\n\x1a\n')) ||
    (type==='image/jpeg' && start.startsWith('\xff\xd8\xff')) ||
    (type==='image/webp' && start.startsWith('RIFF') && start.slice(8,12)==='WEBP') ||
    (type==='application/pdf' && start.startsWith('%PDF-'));
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response(null,{status:204,headers});
  if (request.headers.get('Origin') !== headers['Access-Control-Allow-Origin']) return json({error:'Origem inválida.'},403);
  if (request.method !== 'POST') return json({error:'Método inválido.'},405);
  try {
    const owner = await authorize(request.headers.get('Authorization') ?? '');
    if (typeof owner === 'number') return json({error:'Acesso indisponível para esta sessão.'},owner);
    const payload = await readPayload(request);
    if (!payload) return json({error:'Dados inválidos ou acima do limite.'},400);
    const month = trim(payload.month,10);
    const id = trim(payload.id,36);
    const ownerFilter = 'owner_key=eq.'+encodeURIComponent(owner);
    if (payload.action === 'attachment') {
      if (!idPattern.test(id)) return json({error:'Lançamento inválido.'},400);
      const [row] = await db('mn_adm_expenses?'+ownerFilter+'&id=eq.'+id+'&select=attachment_type,attachment_data');
      if (!row?.attachment_data) return json({error:'Comprovante indisponível.'},404);
      const binary = Uint8Array.from(atob(row.attachment_data), c=>c.charCodeAt(0));
      return new Response(binary,{headers:{...headers,'Content-Type':row.attachment_type,'Content-Disposition':'attachment'}});
    }
    if (!monthPattern.test(month)) return json({error:'Selecione o mês.'},400);
    const center = trim(payload.cost_center,32);
    if (!centers.includes(center)) return json({error:'Centro de custo inválido.'},400);
    if (payload.action === 'list') {
      const cnpj = trim(payload.cnpj,20).toUpperCase().replace(/[^\dA-Z]/g,'');
      const offset = Math.max(0,Math.min(100000,Math.trunc(Number(payload.offset)||0)));
      const where = ownerFilter+'&month=eq.'+month+(cnpj?'&cnpj=eq.'+cnpj:'');
      const [rows,budgets,summary] = await Promise.all([
        db('mn_adm_expenses?'+where+'&select='+content+'&order=updated_at.desc,id&limit=51&offset='+offset),
        db('mn_adm_budgets?'+ownerFilter+'&month=eq.'+month+'&select=cost_center,amount'),
        db('rpc/mn_adm_monthly',{p_owner:owner,p_month:month,p_cnpj:cnpj}),
      ]);
      return json({rows:rows.slice(0,50),more:rows.length>50,budgets,summary});
    }
    if (payload.action === 'budget') {
      const amount = money(payload.amount);
      if (amount === null) return json({error:'Informe um orçamento válido.'},400);
      await db('mn_adm_budgets?on_conflict=owner_key,month,cost_center',{owner_key:owner,month,cost_center:center,amount},
        'resolution=merge-duplicates,return=minimal');
      return json({ok:true});
    }
    if (payload.action === 'save' && idPattern.test(id)) {
      const issued = trim(payload.issued,10);
      if (issued && (!/^\d{4}-\d{2}-\d{2}$/.test(issued) || !Number.isFinite(Date.parse(issued)) ||
        new Date(issued).toISOString().slice(0,10)!==issued)) return json({error:'Data de emissão inválida.'},400);
      const total=money(payload.total);
      if (payload.total!=='' && total===null) return json({error:'Valor total inválido.'},400);
      const data: Payload = {
        owner_key:owner,id,month,supplier:trim(payload.supplier,160),cnpj:trim(payload.cnpj,20).toUpperCase().replace(/[^\dA-Z]/g,''),
        issued:issued||null,total,purpose:trim(payload.purpose,240),cost_center:center,
        responsible:trim(payload.responsible,120),access_key:trim(payload.access_key,64),updated_at:new Date().toISOString(),
      };
      if (typeof payload.attachment_data==='string') {
        const type=trim(payload.attachment_type,32);
        if (!validAttachment(type,payload.attachment_data)) return json({error:'Comprovante inválido. Use uma foto ou PDF de até 4 MB.'},400);
        Object.assign(data,{attachment_type:type,attachment_name:trim(payload.attachment_name,150)||'comprovante',attachment_data:payload.attachment_data});
      }
      const [row]=await db('mn_adm_expenses?on_conflict=owner_key,id&select='+content,data,'resolution=merge-duplicates,return=representation');
      return json(row);
    }
    return json({error:'Operação inválida.'},400);
  } catch { return json({error:'Não foi possível concluir. Tente novamente.'},503); }
});
