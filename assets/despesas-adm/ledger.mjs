const el = id => document.getElementById(id);
const endpoint = 'https://hdsjwbgnlfqgnlidthrc.supabase.co/functions/v1/despesas-adm';
const token = localStorage.getItem('mundonovo.v7.homologacao.session');
const fields = [...document.querySelectorAll('[data-field]')];
const names = { 'cost-center': 'cost_center' };
const currency = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const dateFormat = new Intl.DateTimeFormat('pt-BR',{timeZone:'UTC'});
const palette = ['#e0bb45','#82ba88','#68a6dc','#d99472','#be9be0','#71c2bd','#a8aeb8'];
const monthInput = el('ledger-month');
const cnpjInput = el('ledger-cnpj');
const dialog = el('ledger-dialog');
const budgetCenter = el('ledger-budget-center');
const budgetAmount = el('ledger-budget-amount');
let id = crypto.randomUUID();
let month;
let fileData;
let preview;
let knownBudgets = [];
let offset = 0;
let listVersion = 0;
let attachmentVersion = 0;
let saveTimer;
let queue = Promise.resolve();
let savedSignature = '';

const status = (id,text) => { el(id).textContent = text; };
const monthDate = () => monthInput.value ? monthInput.value+'-01' : '';
const displayDate = value => value ? dateFormat.format(new Date(value+'T00:00:00Z')) : '—';

async function api(payload) {
  const response = await fetch(endpoint, {
    method:'POST',cache:'no-store',
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify(payload),
  });
  if (!response.ok) {
    const data = await response.json().catch(()=>({}));
    throw new Error(data.error || 'Não foi possível acessar os lançamentos.');
  }
  return response;
}

function formValues() {
  const fieldsData=Object.fromEntries(fields.map(field=>[names[field.name] || field.name,field.value.trim()]));
  return {...fieldsData,access_key:el('access-key').value.trim()};
}

function schedule() {
  clearTimeout(saveTimer);
  saveTimer=setTimeout(save,1000);
}

function save() {
  clearTimeout(saveTimer);
  const values=formValues();
  if (!Object.values(values).some(Boolean) && !fileData) return;
  const payload={action:'save', id, month:values.issued ? values.issued.slice(0,7)+'-01' : (month || monthDate()), ...values, ...fileData};
  if (!payload.month) return status('ledger-save-status','Selecione o mês para salvar o lançamento.');
  const signature=JSON.stringify(payload);
  queue=queue.then(async()=>{
    if (savedSignature===signature) return;
    status('ledger-save-status','Salvando lançamento…');
    try {
      await api(payload);
      if (id===payload.id) {
        month=payload.month;
        if (fileData?.attachment_data === payload.attachment_data) fileData=undefined;
        savedSignature=JSON.stringify({action:'save', id:payload.id, month:payload.month, ...values});
        status('ledger-save-status','Lançamento salvo.');
      }
      if (monthDate()===payload.month) await load();
    } catch (error) {
      status('ledger-save-status',error.message || 'Falha ao salvar. Tente novamente.');
    }
  });
}

function button(text, handler) {
  const btn=document.createElement('button');
  btn.type='button';
  btn.textContent=text;
  btn.onclick=handler;
  return btn;
}

async function openAttachment(row, downloadOnly=false) {
  try {
    const blob=await (await api({action:'attachment',id:row.id})).blob();
    const localUrl=URL.createObjectURL(blob);
    const link=el('ledger-download');
    if (downloadOnly) {
      const anchor=document.createElement('a');
      anchor.href=localUrl;
      anchor.download=row.attachment_name;
      anchor.click();
      setTimeout(()=>URL.revokeObjectURL(localUrl),1000);
      return;
    }
    if (preview) URL.revokeObjectURL(preview);
    preview=localUrl;
    link.href=preview;
    link.download=row.attachment_name;
    link.hidden=false;
    const image=el('ledger-image');
    image.hidden=!blob.type.startsWith('image/');
    if (!image.hidden) image.src=preview;
    status('ledger-preview-status',image.hidden?'Use Baixar comprovante para abrir o PDF.':'');
    if (!dialog.open) dialog.showModal();
  } catch (error) {
    status('ledger-list-status',error.message || 'Comprovante indisponível.');
  }
}

function renderTable(rows) {
  el('ledger-rows').replaceChildren(...rows.map(row=>{
    const tr=document.createElement('tr');
    const values=[row.month?.slice(0,7).split('-').reverse().join('/'),row.supplier,row.cnpj,displayDate(row.issued),
      row.total===null?'—':currency.format(row.total),row.purpose,row.cost_center,row.responsible,row.access_key];
    for (const value of values) tr.insertCell().textContent=value||'—';
    const attachments=tr.insertCell();
    if (row.attachment_name) {
      const actions=document.createElement('div');
      actions.className='actions';
      actions.append(button('Visualizar',()=>openAttachment(row)),button('Baixar',()=>openAttachment(row,true)));
      attachments.append(actions);
    } else attachments.textContent='—';
    return tr;
  }));
}

function renderBudget(summary,budgets) {
  const values=new Map(summary.map(row=>[row.cost_center,Number(row.total)||0]));
  const limits=new Map(budgets.map(row=>[row.cost_center,Number(row.amount)]));
  const total=[...values.values()].reduce((a,b)=>a+b,0);
  const general=limits.get('');
  const sumLimits=[...limits].filter(([name])=>name).reduce((sum,[,value])=>sum+value,0);
  const planned=general ?? sumLimits;
  status('ledger-totals',[
    'Realizado '+currency.format(total),
    (general===undefined?'Soma dos orçamentos por centro de custo ':'Orçamento geral ')+currency.format(planned),
    'Saldo '+currency.format(planned-total),
  ].join(' · '));
  const names=[...new Set([...values.keys(),...[...limits.keys()].filter(Boolean)])];
  const pie=el('ledger-pie');
  const legend=el('ledger-legend');
  pie.replaceChildren();
  legend.replaceChildren();
  pie.hidden=total<=0;
  let start=0;
  for (const [index,name] of names.entries()) {
    const value=values.get(name)||0;
    const share=total>0?value/total*100:0;
    const row=document.createElement('li');
    const color=palette[index%palette.length];
    const mark=document.createElementNS('http://www.w3.org/2000/svg','svg');
    mark.setAttribute('viewBox','0 0 12 12');
    mark.setAttribute('width','12');
    mark.setAttribute('height','12');
    mark.setAttribute('aria-hidden','true');
    const swatch=document.createElementNS(mark.namespaceURI,'rect');
    for(const [key,val] of Object.entries({width:12,height:12,fill:color}))swatch.setAttribute(key,val);
    mark.append(swatch);
    row.append(mark,' '+(name||'Sem centro de custo')+' · '+currency.format(value)+' ('+
      new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1}).format(share)+'%)'+
      (limits.has(name)&&name?' · Orçado '+currency.format(limits.get(name)):''));
    legend.append(row);
    if (share<=0) continue;
    const arc=document.createElementNS(mark.namespaceURI,'circle');
    for(const [key,val] of Object.entries({cx:50,cy:50,r:24,fill:'none',stroke:color,'stroke-width':48,pathLength:100,
      'stroke-dasharray':share+' '+(100-share),'stroke-dashoffset':-start,transform:'rotate(-90 50 50)'}))arc.setAttribute(key,val);
    pie.append(arc);
    start+=share;
  }
}

async function load() {
  const current=++listVersion;
  if (!monthDate()) {
    status('ledger-list-status','Selecione um mês.');
    return;
  }
  status('ledger-list-status','Carregando lançamentos…');
  try {
    const response=await api({action:'list',month:monthDate(),cnpj:cnpjInput.value,offset});
    const {rows,more,budgets,summary}=await response.json();
    if (current!==listVersion) return;
    renderTable(rows);
    knownBudgets=budgets;
    renderBudget(summary,budgets);
    el('ledger-prev').hidden=!offset;
    el('ledger-next').hidden=!more;
    status('ledger-list-status',rows.length?'':'Nenhum lançamento neste filtro.');
  } catch (error) {
    if (current===listVersion) status('ledger-list-status',error.message);
  }
}

function selectFile(file) {
  if (!file) return;
  const current=++attachmentVersion;
  if (!['image/jpeg','image/png','image/webp','application/pdf'].includes(file.type) || file.size>4*1024*1024) {
    status('ledger-save-status','Use uma foto JPEG, PNG ou WebP, ou um PDF, de até 4 MB.');
    return;
  }
  const reader=new FileReader();
  reader.onload=()=>{
    if(current!==attachmentVersion) return;
    fileData={attachment_data:String(reader.result).split(',')[1],attachment_type:file.type,attachment_name:file.name};
    status('ledger-filename',file.name);
    schedule();
  };
  reader.onerror=()=>status('ledger-save-status','Não foi possível ler o comprovante.');
  reader.readAsDataURL(file);
}

const parts=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit'}).formatToParts(new Date());
monthInput.value=parts.find(p=>p.type==='year').value+'-'+parts.find(p=>p.type==='month').value;
const filter=()=>{offset=0;load();};
monthInput.addEventListener('change',filter);
el('ledger-filter').onclick=filter;
el('ledger-prev').onclick=()=>{offset-=50;load();};
el('ledger-next').onclick=()=>{offset+=50;load();};
el('ledger-save').onclick=save;
el('ledger-close').onclick=()=>dialog.close();
dialog.addEventListener('close',()=>{
  if(preview) URL.revokeObjectURL(preview);
  preview=undefined;
  el('ledger-image').removeAttribute('src');
  el('ledger-download').removeAttribute('href');
});
el('ledger-attachment').addEventListener('change',event=>selectFile(event.target.files[0]));
for (const field of [...fields,el('access-key')]) field.addEventListener('input',schedule);
document.addEventListener('despesas:attachment',event=>selectFile(event.detail));
document.addEventListener('despesas:change',schedule);
document.addEventListener('despesas:ready',load);
document.addEventListener('despesas:flush',save);
document.addEventListener('despesas:reset',()=>{
  clearTimeout(saveTimer);
  ++attachmentVersion;
  id=crypto.randomUUID();
  month=undefined;
  fileData=undefined;
  savedSignature='';
  el('ledger-attachment').value='';
  status('ledger-filename','');
  status('ledger-save-status','');
});
for (const option of document.querySelector('[name="cost-center"]').options) {
  if(option.value) budgetCenter.add(new Option(option.text,option.value));
}
budgetCenter.addEventListener('change',()=>{
  budgetAmount.value=knownBudgets.find(row=>row.cost_center===budgetCenter.value)?.amount ?? '';
});
el('ledger-budget').addEventListener('submit',async event=>{
  event.preventDefault();
  const submit=event.submitter;
  if (submit) submit.disabled=true;
  try {
    await api({action:'budget',month:monthDate(),cost_center:budgetCenter.value,amount:budgetAmount.value});
    status('ledger-budget-status','Orçamento salvo.');
    await load();
  } catch(error) {status('ledger-budget-status',error.message);}
  finally {if(submit) submit.disabled=false;}
});
if (!el('workspace').hidden) load();
