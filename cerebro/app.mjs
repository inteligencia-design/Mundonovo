import {agentRoles,areas,buildGraph,geography,memory,probes,related,repository,revision,statusLabels} from './catalog.mjs?v=20261219-fechamento-interno';
import {createMonitor,reviewProbe} from './monitor.mjs?v=20261219-fechamento-interno';
import {mountScene} from './scene.mjs?v=20261224-circuito-bem-mais-lento';
import {nextCron} from './schedule.mjs';
import workflows from './workflows.mjs';
import tradeSnapshot from './trade.mjs';

const $ = id => document.getElementById(id);
const sourceRoot = 'https://raw.githubusercontent.com/inteligencia-design/Mundonovo/main/data/';
const apiRoot = 'https://api.github.com/repos/inteligencia-design/Mundonovo/actions/workflows/';
const publishedPortal = 'https://inteligencia-design.github.io/Mundonovo/portal-v7.html';
const graph = buildGraph(workflows);
const levelLabels = ['Núcleo','Área','Módulo','Serviço','Dados','Rotina','Evidência'];
const nodes = new Map(graph.nodes.map(node=>[node.id,node]));
const probeById = new Map(probes.map(probe=>[probe.id,probe]));
const probesByArea = new Map(areas.map(([id])=>[id,probes.filter(probe=>nodes.get(probe.module)?.area===id)]));
const runReports = new Map();
const updateCards = [];
const areaStatusOrder = ['failed','stale','running','maintenance','unknown','operational'];
const tabs = [
  ['cerebro','SISTEMA CENTRAL'],['mundo','Mundo'],['conectividade','Conectividade'],['atualizacoes','Atualizações'],
  ['diagnostico','Diagnóstico'],['automacoes','Automações'],['memoria','Memória'],['agentes','Agentes'],
  ['historico','Histórico'],['seguranca','Segurança']
];
let current = 'cerebro';
let selected = 'brain';
let flat = matchMedia('(prefers-reduced-motion: reduce)').matches;
let query = '';
let filter = '';
let rendered = false;
let trade = tradeSnapshot;
let updateBatch = null;
let lastChecked = 0;
const marketEndpoint = 'https://hdsjwbgnlfqgnlidthrc.supabase.co/functions/v1/mn-market-close';

function fetchProbe(probe, signal) {
  const options = {signal,cache:'no-store',credentials:'omit',redirect:'error'};
  if (!probe.privateFeed) return fetch(new URL(probe.file,sourceRoot), options);
  const token = localStorage.getItem('mundonovo.v7.homologacao.session');
  if (!token) return Promise.resolve(new Response(null,{status:401}));
  return fetch(marketEndpoint,{...options,method:'POST',headers:{Authorization:'Bearer '+token}});
}

const monitor = createMonitor({
  fetchData:fetchProbe,
  onChange:()=>{scene.refresh();renderDynamic();}
});
const scene = mountScene($('scene'),graph,geography,selectNode,id=>monitor.status(id));
scene.trade(trade.routes);

function el(tag,text,className) {
  const element=document.createElement(tag);
  if (text !== undefined) element.textContent=text;
  if (className) element.className=className;
  return element;
}

function button(label,callback,options = {}) {
  const item=el('button',label,options.className);
  item.type='button';item.disabled=Boolean(options.disabled);
  if (options.pressed !== undefined) item.setAttribute('aria-pressed',String(options.pressed));
  item.addEventListener('click',callback);
  return item;
}

function link(label,url) {
  const item=el('a',label);
  item.href=url;item.target='_blank';item.rel='noopener noreferrer';
  return item;
}

function badge(status) {return el('span',statusLabels[status],'badge '+status);}

function statusBrain() {
  const ns='http://www.w3.org/2000/svg';
  const icon=document.createElementNS(ns,'svg');
  const outline=document.createElementNS(ns,'path');
  icon.setAttribute('class','status-brain');
  icon.setAttribute('viewBox','0 0 24 24');
  icon.setAttribute('aria-hidden','true');
  outline.setAttribute('d','M12 5a3 3 0 0 0-5.8-1A3.7 3.7 0 0 0 3.8 9a4 4 0 0 0 .1 6A3.8 3.8 0 0 0 7 20a3 3 0 0 0 5-.7A3 3 0 0 0 17 20a3.8 3.8 0 0 0 3.1-5 4 4 0 0 0 .1-6 3.7 3.7 0 0 0-2.4-5A3 3 0 0 0 12 5v14.3M6.2 4a3.5 3.5 0 0 0 1 3m-3.4 2a3.5 3.5 0 0 1 3.3 1.5M3.9 15a3.5 3.5 0 0 1 3.7-.5M7 20a3.5 3.5 0 0 1 1.2-2.6M17.8 4a3.5 3.5 0 0 1-1 3m3.4 2a3.5 3.5 0 0 0-3.3 1.5m3.2 4.5a3.5 3.5 0 0 0-3.7-.5M17 20a3.5 3.5 0 0 0-1.2-2.6');
  icon.append(outline);
  return icon;
}

function legendStatus(status) {
  const entry=el('span',undefined,'badge legend-item '+status);
  entry.append(statusBrain(),el('span',statusLabels[status]));
  return entry;
}
// Faixa de componentes e seus estados de verificação.
const tickerItems = [];
function buildComponentTicker() {
  const track=$('component-ticker-track');
  const groups=[el('div',undefined,'component-ticker-group'),el('div',undefined,'component-ticker-group')];
  groups[1].setAttribute('aria-hidden','true');
  for (const node of graph.nodes) {
    const relatedProbes=probes.filter(probe=>
      node.level===1 || (node.level===2 && nodes.get(probe.module)?.area===node.id) ||
      node.probe===probe.id || node.id===probe.module || node.id===probe.source ||
      (probe.workflow && node.id==='job:'+probe.workflow));
    const copies=groups.map(group=>{
      const item=el('span',undefined,'component-ticker-item badge unknown');
      item.append(statusBrain(),el('span',node.name));
      group.append(item);
      return item;
    });
    tickerItems.push({copies,relatedProbes,name:node.name});
  }
  track.append(...groups);
  const pause=$('component-ticker-pause');
  pause.addEventListener('click',()=>{
    const paused=pause.getAttribute('aria-pressed')!=='true';
    pause.setAttribute('aria-pressed',String(paused));
    pause.textContent=paused?'Retomar faixa':'Pausar faixa';
    $('component-ticker').classList.toggle('is-paused',paused);
  });
  renderComponentTicker();
}

function renderComponentTicker() {
  for (const {copies,relatedProbes,name} of tickerItems) {
    const states=relatedProbes.map(probe=>monitor.status(probe.id));
    const state=areaStatusOrder.find(candidate=>states.includes(candidate))??'unknown';
    for (const item of copies) {
      item.className='component-ticker-item badge '+state;
      item.title=name+' · '+statusLabels[state];
      item.setAttribute('aria-label',name+' · '+statusLabels[state]);
    }
  }
}

function date(value) {return Number.isFinite(value)?new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(value):'Sem registro';}
function section(title,body) {
  const item=el('article',undefined,'entry');
  item.append(el('h3',title));
  if (body) item.append(el('p',body,'meta'));
  return item;
}
function fields(values) {
  const dl=el('dl',undefined,'field');
  for (const [k,v] of values) dl.append(el('dt',k),el('dd',v ?? 'Não verificado'));
  return dl;
}
function normalize(value) {return value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim();}
function matches(text,term) {return normalize(text).includes(normalize(term));}
function announce(text) {$('announcement').textContent=text;}
function rows() {return el('div',undefined,'rows');}
function empty(container,message) {if(!container.childElementCount)container.append(el('p',message,'meta'));}

function linkedNodes(ids,title) {
  const heading=el('h3',title);
  const list=el('ul',undefined,'details-list');
  for (const id of ids) {
    const item=el('li');
    item.append(button(nodes.get(id).name,()=>selectNode(id)));
    list.append(item);
  }
  return [heading,list];
}

function selectNode(id) {
  if (!nodes.has(id)) return;
  if (current==='mundo' && !geography.some(place=>place.id===id)) {
    location.hash='cerebro';
    route();
  }
  selected=id;
  scene.select(id);
  if (current==='cerebro') filterUpdateCards(nodes.get(id));
  if (current==='mundo') renderDetail();
  for (const item of $('node-list').querySelectorAll('button')) {
    item.setAttribute('aria-pressed',String(item.dataset.id===id));
  }
}

function probeDetails(probe,report) {
  const workflow=workflows.find(item=>item.file===probe.workflow);
  const reference=report?.referenceDay?.split('-').reverse().join('/') ?? date(report?.observed);
  return fields([
    ['Disponibilidade',report?.availability],['Qualidade',report?.quality],['Atualidade',report?.freshness],
    ['Data de referência',reference],['Janela de atualidade',probe.days?probe.days+' dias':'Sem janela definida'],
    ['Latência do artefato',report?.latency===undefined?undefined:report.latency+' ms'],
    ['Última verificação',date(report?.finished)],['Último sucesso da sessão',date(report?.lastSuccess)],
    ['Falhas confirmadas',report?.counts?.failed],['Sucesso na sessão',report?report.counts.success+' / '+report.counts.total:undefined],
    ['Rotina de origem',workflow?.name],
    ['Próxima janela prevista',date(nextCron(workflow?.schedule))],
    ['Frequência UTC',workflow?.schedule.join(' • ') || undefined]
  ]);
}

function renderDetail() {
  const target=$('detail');
  const node=nodes.get(selected);
  const place=current==='mundo' && geography.find(item=>item.id===node.id);
  const upstream=related(node.id,graph.edges,true);
  const downstream=related(node.id,graph.edges);
  const probe=probeById.get(node.probe);
  target.replaceChildren(el('p',place?'Localização pública':node.level===1?'Núcleo central':'Nível '+node.level,'eyebrow'),
    el('h2',place?place.name:node.name));
  if (place) target.append(el('p',place.region+' · '+place.note,'meta'));
  if (place && node.id==='stat') {
    const quantities=new Intl.NumberFormat('pt-BR');
    target.append(el('h3','Importações brasileiras de óleo de palma'),
      el('p','Comex Stat · '+trade.month+' · origens com localização disponível. Os arcos ligam países, sem traçar a rota dos navios.','meta'),
      fields(trade.routes.slice(0,6).map(row=>[row.country,quantities.format(row.kg)+' kg'])),
      button('Consultar dados mais recentes',()=>verify([probeById.get('comex-feed')]),{disabled:monitor.pending.has('comex-feed')}));
  }
  if (node.note) target.append(el('p',node.note,'meta'));
  if (node.path) target.append(link('Evidência no repositório',repository+'/blob/'+revision+'/'+node.path));
  if (probe) {
    target.append(probeDetails(probe,monitor.reports.get(probe.id)),
      button('Verificar artefato',()=>verify([probe]),{disabled:monitor.pending.has(probe.id)}));
  }
  if (upstream.length) target.append(...linkedNodes(upstream,'Dependências'));
  if (downstream.length) target.append(...linkedNodes(downstream,'Impacto potencial'));
  if (!upstream.length && !downstream.length) target.append(el('p','Fluxo técnico a validar.','meta'));
}

function renderDirectory() {
  const target=$('node-list');
  target.replaceChildren();
  const shown=current==='mundo'?geography.map(place=>({id:place.id,name:place.name+' · '+place.note})):graph.nodes;
  for (const node of shown.filter(item=>matches(item.name,$('filter-nodes').value))) {
    const item=button(node.name,()=>{
      if (current==='mundo') selectNode(node.id);
      else focusChip(node.id==='brain'?'':node.id);
    },{pressed:node.id===selected});
    item.dataset.id=node.id;
    target.append(item);
  }
  empty(target,'Nenhum componente encontrado.');
}

function pendingChecks() {
  return probes.filter(probe => {
    const report=monitor.reports.get(probe.id);
    return report && report.status!=='operational' && !monitor.pending.has(probe.id);
  });
}

function resultSummary(reports) {
  const counts={operational:0,stale:0,failed:0,unknown:0};
  for (const report of reports) counts[report.status]+=1;
  return [
    [counts.operational,'em dia'],[counts.stale,'com atenção'],
    [counts.failed,'com falha'],[counts.unknown,'sem confirmação']
  ].filter(([count])=>count).map(([count,label])=>count+' '+label).join(' · ');
}

function focusChip(id) {
  selectNode(id || 'brain');
  const node=nodes.get(id);
  scene.focus(node?.level>5?'':id);
  for (const item of $('chip-focus').children) {
    item.setAttribute('aria-pressed',String(item.dataset.target===id));
  }
}

function updateCard(list,id,name,context,selection,grouped) {
  const card=el('li',undefined,'update-card');
  const heading=el('div',undefined,'update-card-heading');
  const copy=el('div');
  copy.append(el('h4',name));
  const note=el('p',context,'update-card-note');
  if (context || grouped) copy.append(note);
  heading.append(statusBrain(),copy);
  const status=el('span',undefined,'update-card-status');
  const foot=el('div',undefined,'update-card-foot');
  foot.append(status);
  const action=selection.length?button(grouped?'Verificar pendentes':'Verificar',()=>{
    if (action.getAttribute('aria-disabled')==='true') return;
    verify(selection.filter(probe=>needsVerification(monitor.status(probe.id))),grouped);
  }):null;
  if (action) {
    action.setAttribute('aria-label',(grouped?'Verificar pendências de ':'Verificar ')+name);
    foot.append(action);
  }
  card.append(heading,foot);
  let market;
  if (id==='ticker-feed') {
    const details=el('details');
    const rows=el('dl');
    details.hidden=true;
    details.append(el('summary','Fechamentos'),rows);
    card.append(details);
    market={details,rows,quotes:null};
  }
  list.append(card);
  updateCards.push({id,card,selection,grouped,note,status,action,market});
}

function needsVerification(state) {
  return state==='unknown' || state==='stale' || state==='failed';
}

function buildUpdateCards() {
  for (const [id,name] of areas) updateCard($('area-update-cards'),id,name,'',probesByArea.get(id),true);
  const leftList=$('left-source-update-cards');
  const rightList=$('source-update-cards');
  // As áreas já ocupam a coluna esquerda. Divida as fontes para equilibrar o total de cartões.
  const leftCount=Math.max(0,Math.floor((probes.length-areas.length)/2));
  for (const [index,probe] of probes.entries()) {
    const list=index<leftCount?leftList:rightList;
    updateCard(list,probe.id,probe.label,nodes.get(probe.module).name,[probe],false);
  }
  leftList.closest('section').hidden=leftCount===0;
}

function filterUpdateCards(node) {
  const overview=node.level===1;
  const area=node.level===2;
  const relatedProbes=area?probesByArea.get(node.id):
    probes.filter(probe=>node.probe===probe.id || node.id===probe.module || node.id===probe.source ||
      (probe.workflow && node.id==='job:'+probe.workflow));
  const allowed=new Set(relatedProbes.map(probe=>probe.id));
  for (const {id,card,grouped} of updateCards) {
    card.hidden=!(overview || (grouped?area && id===node.id:allowed.has(id)));
  }
  let visible=false;
  for (const rail of [$('area-updates'),$('source-updates')]) {
    rail.hidden=!rail.querySelector('.update-card:not([hidden])');
    visible ||= !rail.hidden;
  }
  $('area-filter-empty').hidden=visible;
}

const marketNumber = new Intl.NumberFormat('pt-BR',{maximumFractionDigits:3});

function renderUpdateCards() {
  for (const {card,selection,grouped,note,status,action,market} of updateCards) {
    if (market) {
      const quotes=monitor.reports.get('ticker-feed')?.quotes ?? null;
      if (market.quotes!==quotes) {
        market.quotes=quotes;
        market.details.hidden=!quotes?.length;
        market.rows.replaceChildren(...(quotes??[]).flatMap(quote=>[
          el('dt',quote.name),
          el('dd',marketNumber.format(quote.price)+' pts · '+quote.as_of.split('-').reverse().join('/'))
        ]));
      }
    }
    const states=selection.map(probe=>monitor.status(probe.id));
    const state=areaStatusOrder.find(candidate=>states.includes(candidate))??'unknown';
    const pending=states.filter(needsVerification).length;
    card.dataset.state=state;
    status.textContent=states.length?statusLabels[state]:'Sem fontes';
    if (grouped && states.length) {
      const healthy=states.filter(value=>value==='operational').length;
      const running=states.filter(value=>value==='running').length;
      note.textContent=healthy+' de '+states.length+' em dia'+(running?' · '+running+' em verificação':'');
    }
    if (action) action.setAttribute('aria-disabled',String(!pending || (grouped && Boolean(updateBatch))));
  }
}

function renderUpdateControls() {
  if (current==='cerebro') renderUpdateCards();
  const progress=$('update-progress');
  progress.hidden=!updateBatch;
  if (updateBatch) {
    progress.max=updateBatch.total;
    progress.value=updateBatch.finished;
    announce('Verificando fontes · '+updateBatch.finished+' de '+updateBatch.total+' concluídas');
  }
  $('update-time').textContent=lastChecked?'Última verificação · '+date(lastChecked):probes.length+' fontes disponíveis';
  $('probe-all').disabled=Boolean(updateBatch) || probes.every(probe=>monitor.pending.has(probe.id));
  if ($('probe-selection')) $('probe-selection').disabled=Boolean(updateBatch);
  if ($('probe-pending')) {
    const count=pendingChecks().length;
    $('probe-pending').disabled=Boolean(updateBatch)||!count;
    $('probe-pending').textContent=count?'Reverificar pendências ('+count+')':'Reverificar pendências';
  }
}

async function verify(selection, grouped = selection.length>1) {
  if (!selection.length) return;
  if (grouped && updateBatch) return;
  const batch=grouped?{total:selection.length,finished:0}:null;
  if (batch) updateBatch=batch;
  else if (!updateBatch) announce('Verificando '+selection[0].label+'…');
  renderUpdateControls();
  const reports=await Promise.all(selection.map(async probe=>{
    const report=await monitor.enqueue(probe);
    lastChecked=Math.max(lastChecked,report.finished);
    if (batch) batch.finished+=1;
    renderUpdateControls();
    return report;
  }));
  if (batch) updateBatch=null;
  renderUpdateControls();
  if (!updateBatch) {
    const title=batch?'Verificação concluída':selection[0].label;
    announce(title+' · '+resultSummary(reports));
  }
  return reports;
}

async function runProcessReview() {
  const panel=$('process-review');
  panel.hidden=true;
  const reports=await verify(probes,true);
  if (!reports) return;

  const findings=reports.flatMap((report,index)=>{
    const probe=probes[index];
    const finding=reviewProbe(report,probe);
    return finding?[{probe,report,finding}]:[];
  });
  const recovered=findings.filter(({finding})=>finding.recovered).length;
  const pending=findings.length-recovered;
  const summary=[pending+' para revisar'];
  if (recovered) summary.push(recovered+' em dia após nova tentativa');
  $('process-review-summary').textContent='Revisão de processos · '+summary.join(' · ');
  const list=$('process-review-items');
  list.replaceChildren();
  for (const {probe,report,finding} of findings) {
    const item=el('li');
    const heading=el('div',undefined,'process-review-heading');
    heading.append(el('strong',probe.label),badge(report.status));
    item.append(heading,el('p',finding.reason));
    if (finding.action) item.append(el('p',finding.action,'meta'));
    if (finding.action && probe.workflow) {
      item.append(link('Abrir rotina no GitHub',repository+'/actions/workflows/'+probe.workflow));
    }
    list.append(item);
  }
  if (!findings.length) list.append(el('li','Todas as fontes verificadas estão em dia.'));
  panel.open=false;
  panel.hidden=false;
}

function searchBar(placeholder,options) {
  const tools=el('div',undefined,'tools');
  const input=el('input');
  input.type='search';input.placeholder=placeholder;input.setAttribute('aria-label',placeholder);input.value=query;
  input.addEventListener('input',()=>{query=input.value;renderRows();});
  tools.append(input);
  for (const [value,label] of options??[]) {
    const item=button(label,()=>{
      filter=value;
      for(const child of tools.querySelectorAll('button'))child.setAttribute('aria-pressed',String(child.dataset.filter===value));
      renderRows();
    },{pressed:filter===value});
    item.dataset.filter=value;
    tools.append(item);
  }
  return tools;
}

function connectivity(output) {
  for (const node of graph.nodes.filter(item=>(!filter||String(item.level)===filter) && matches(item.name+' '+(item.path??''),query))) {
    const item=section(node.name,levelLabels[node.level-1]+(node.note?' · '+node.note:''));
    item.append(button('Ver conexões',()=>{location.hash='cerebro';route();selectNode(node.id);}));
    if (node.path) item.append(document.createTextNode(' '),link('Código ou evidência',repository+'/blob/'+revision+'/'+node.path));
    output.append(item);
  }
}

function checks(output) {
  for (const probe of matchingProbes()) {
    const report=monitor.reports.get(probe.id);
    const affected=related(probe.id,graph.edges).filter(id=>nodes.get(id).level===3).map(id=>nodes.get(id).name);
    const item=section(probe.label,probe.file);
    item.append(badge(monitor.status(probe.id)));
    if (current==='diagnostico') {
      item.append(probeDetails(probe,report),el('p','Impacto potencial · '+(affected.join(', ') || 'A avaliar'),'meta'));
      if (report?.reason) item.append(el('p',report.reason,'error'));
      const finding=report && reviewProbe(report,probe);
      if (finding?.action) item.append(el('p',finding.action,'meta'));
    }
    item.append(el('div',undefined,'check-actions'));
    item.lastChild.append(button('Verificar artefato',()=>verify([probe]),{disabled:monitor.pending.has(probe.id)}));
    if (probe.workflow) item.append(link('Rotina no GitHub',repository+'/actions/workflows/'+probe.workflow));
    output.append(item);
  }
}

function matchingProbes() {
  return probes.filter(item=>matches(item.label+' '+item.file,query) && (!filter || nodes.get(item.module)?.area===filter));
}

async function fetchRuns(workflow) {
  if (runReports.get(workflow.file)?.busy) return;
  runReports.set(workflow.file,{busy:true});
  renderRows();
  try {
    const response=await fetch(apiRoot+encodeURIComponent(workflow.file)+'/runs?branch=main&per_page=10',{
      signal:AbortSignal.timeout(9000),credentials:'omit',cache:'no-store',redirect:'error'
    });
    if (!response.ok) {
      const message=[403,429].includes(response.status)?'A API limitou ou restringiu a consulta. Consulte o GitHub.':'GitHub respondeu HTTP '+response.status+'.';
      runReports.set(workflow.file,{message});
    } else {
      const data=await response.json();
      if (!Array.isArray(data.workflow_runs)) throw Error();
      runReports.set(workflow.file,{runs:data.workflow_runs});
    }
  } catch {
    runReports.set(workflow.file,{message:'Não foi possível consultar o histórico do GitHub.'});
  }
  if (current==='automacoes') renderRows();
}

const conclusions={success:'Sucesso',failure:'Falha',cancelled:'Cancelada',timed_out:'Tempo limite',skipped:'Ignorada',in_progress:'Em execução',queued:'Na fila'};
function automations(output) {
  for (const workflow of workflows.filter(item=>matches(item.name+' '+item.file,query))) {
    const item=section(workflow.name,workflow.schedule.length?'Cron UTC · '+workflow.schedule.join(' • '):'Sem agenda declarada no arquivo');
    if (workflow.schedule.length) item.append(el('p','Próxima janela prevista · '+date(nextCron(workflow.schedule)),'meta'));
    const report=runReports.get(workflow.file);
    const runs=report?.runs;
    if (report?.message) item.append(el('p',report.message,'error'));
    if (runs?.length) {
      const latest=runs[0];
      const good=runs.find(item=>item.conclusion==='success');
      item.append(fields([
        ['Última execução',date(Date.parse(latest.run_started_at ?? latest.created_at))],
        ['Resultado',conclusions[latest.conclusion ?? latest.status] ?? 'Indeterminado'],
        ['Último sucesso na amostra',date(Date.parse(good?.run_started_at ?? good?.created_at))],
        ['Sucesso na amostra',runs.filter(item=>item.conclusion==='success').length+' / '+runs.length],
        ['Falhas na amostra',String(runs.filter(item=>item.conclusion==='failure').length)]
      ]));
      if (Number.isSafeInteger(latest.id)) item.append(link('Execução e logs',repository+'/actions/runs/'+latest.id));
    }
    if (runs?.length===0) item.append(el('p','Nenhuma execução retornada para main.','meta'));
    item.append(button(report?.busy?'Consultando…':'Consultar execuções',()=>fetchRuns(workflow),{disabled:report?.busy}),
      link(workflow.dispatch?'Abrir rotina manual no GitHub':'Abrir rotina no GitHub',repository+'/actions/workflows/'+workflow.file));
    output.append(item);
  }
}

function memoryRows(output) {
  for (const resource of memory.filter(item=>(!filter||item.category===filter) && matches(item.title+' '+item.summary,query))) {
    const item=section(resource.title,resource.category+' · '+resource.summary);
    item.append(el('p','Registro v'+resource.version,'meta'),link('Consultar fonte',resource.url));
    output.append(item);
  }
}

function agents(output) {
  for (const agent of agentRoles.filter(item=>matches(item.role,query))) output.append(section(agent.role,agent.mode+' · '+agent.boundary));
}

function historyRows(output) {
  for (const record of monitor.history.filter(item=>matches(item.label+' '+item.state,query))) {
    const item=section(record.label,record.state);
    item.append(fields([['Solicitação',date(record.requested)],['Início',date(record.started)],['Término',date(record.finished)],
      ['Tentativas',record.attempts],['Evidência',record.reason]]));
    if (record.status) item.append(badge(record.status));
    output.append(item);
  }
}

function security(output) {
  output.append(section('Escopo de dados','Esta central consulta arquivos já públicos do repositório. O inventário exclui credenciais, acessos individuais e registros corporativos privados.'),
    section('Ações administrativas','A central abre a rotina oficial do GitHub. O GitHub valida a conta, as permissões e os requisitos de autenticação antes de permitir alterações.'),
    section('Histórico e auditoria','A sessão mantém as verificações locais. Execuções de coleta e logs oficiais permanecem no GitHub Actions.'),
    section('Permissões do portal','O card é exibido dentro da home autenticada. O conteúdo estático usa apenas informações públicas.'),
    section('Notificações','Mundo Connect está mapeado no grafo. Alertas automáticos dependem da integração com um canal autenticado.'));
}

const renderers={conectividade:connectivity,atualizacoes:checks,diagnostico:checks,automacoes:automations,memoria:memoryRows,agentes:agents,historico:historyRows,seguranca:security};
const descriptions={
  conectividade:'Inventário rastreável à base versionada. A relação de dependência aparece no Cérebro.',
  atualizacoes:'A verificação lê o artefato atual e reprocessa sua validação. A coleta e a publicação de dados usam as rotinas oficiais do GitHub.',
  diagnostico:'Cada resultado descreve o artefato publicado. As verificações de integração privada e de qualidade comercial exigem evidências adicionais.',
  automacoes:'Agenda declarada e consulta sob demanda às dez execuções mais recentes da branch main.',
  memoria:'Catálogo pesquisável de referências e registros técnicos.',
  agentes:'Funções propostas para uma futura central de agentes.',
  historico:'Fila e histórico de verificações desta sessão.',
  seguranca:'Acesso, dados e rastreabilidade no Cérebro Mundo Novo.'
};
function renderRows() {
  const target=$('workspace-rows');
  if (!target) return;
  const focused=document.activeElement;
  const action=focused?.tagName==='BUTTON' && target.contains(focused)
    ? {index:[...target.children].indexOf(focused.closest('.entry')),text:focused.textContent}:null;
  target.replaceChildren();
  renderers[current]?.(target);
  empty(target,current==='historico'?'Nenhuma verificação registrada nesta sessão.':'Nenhum resultado encontrado.');
  if (action && action.index>=0) {
    [...(target.children[action.index]?.querySelectorAll('button')??[])].find(item=>item.textContent===action.text && !item.disabled)?.focus({preventScroll:true});
  }
}

function renderDynamic() {
  if (!rendered) return;
  renderComponentTicker();
  const latestTrade=monitor.reports.get('comex-feed')?.trade;
  if (latestTrade && latestTrade!==trade) {trade=latestTrade;scene.trade(trade.routes);}
  if (current==='mundo') renderDetail();
  if (['atualizacoes','diagnostico','historico'].includes(current)) renderRows();
  renderUpdateControls();
}

function route() {
  const id=location.hash.slice(1);
  const next=tabs.find(([key])=>key===id)?.[0]??'cerebro';
  if (rendered && next===current) return;
  current=next;query='';filter='';
  const visual=current==='cerebro'||current==='mundo';
  $('component-directory').hidden=!visual;
  $('network').hidden=!visual;
  $('workspace').hidden=visual;
  $('detail').hidden=current!=='mundo';
  $('navigation').hidden=current==='cerebro';
  $('module-footer').hidden=current==='cerebro';
  for (const item of $('navigation').children) {
    if (item.hash==='#'+current) item.setAttribute('aria-current','page');
    else item.removeAttribute('aria-current');
  }
  if (visual) {
    const world=current==='mundo';
    $('chip-focus').hidden=world;
    if (world) {
      $('area-updates').hidden=true;
      $('source-updates').hidden=true;
      $('area-filter-empty').hidden=true;
    }
    $('scene-title').textContent=world?'Geografia das fontes':'Sistema Central';
    $('scene-kicker').textContent=world?'Mundo':'I.A';
    $('scene').setAttribute('aria-label',world?'Globo das fontes de dados. Use a lista de locais para navegar por teclado.':'Rede interativa. Use a lista de componentes para navegar por teclado.');
    $('component-ticker').hidden=world;
    const legend=$('legend');
    legend.setAttribute('aria-label',world?'Legenda do mapa':'Legenda de status');
    legend.replaceChildren(...(world?[el('span','Pontos de referência e fluxos agregados do Comex Stat · mapa Natural Earth')]:Object.keys(statusLabels).map(legendStatus)));
    $('filter-nodes').value='';
    scene.mode(world?'world':'brain');
    if (world) selectNode('stat');
    else focusChip('');
    renderDirectory();
  } else {
    const target=$('workspace');
    target.replaceChildren(el('h2',tabs.find(([key])=>key===current)[1]),el('p',descriptions[current],'meta'));
    if (current!=='seguranca') {
      const options=current==='memoria'?['','Projetos','Áreas','Recursos','Arquivos'].map(value=>[value,value||'Todas']):
        current==='conectividade'?['','3','4','5','6','7'].map((value,index)=>[value,['Todos','Módulos','Serviços','Dados','Rotinas','Evidências'][index]]):
        ['atualizacoes','diagnostico'].includes(current)?[['','Todos'],['mercado','Mercado'],['comercio','Comércio']]:null;
      target.append(searchBar('Buscar em '+tabs.find(([key])=>key===current)[1].toLowerCase(),options));
    }
    if (current==='atualizacoes') {
      const controls=el('div',undefined,'tools');
      const verifySelection=button('Verificar seleção',()=>{
        const items=matchingProbes();
        if (items.length) verify(items,true);
        else announce('Nenhum artefato corresponde à seleção.');
      });
      verifySelection.id='probe-selection';
      const verifyPending=button('Reverificar pendências',()=>verify(pendingChecks(),true));
      verifyPending.id='probe-pending';
      controls.append(verifySelection,verifyPending);
      target.append(controls);
    }
    const area=rows();
    area.id='workspace-rows';
    target.append(area);
    renderRows();
  }
  rendered=true;
  renderUpdateControls();
}

buildComponentTicker();
buildUpdateCards();
for (const [id,label] of [['','Visão geral'],['brain','Núcleo'],...areas]) {
  const item=button(label,()=>focusChip(id),{pressed:!id});
  item.dataset.target=id;
  $('chip-focus').append(item);
}

for (const [id,label] of tabs) {
  const anchor=el('a',label);
  anchor.href='#'+id;
  $('navigation').append(anchor);
}
if (!location.hostname.endsWith('github.io')) {
  $('portal').href=publishedPortal;
  $('portal-logo').href=publishedPortal;
}
$('probe-all').addEventListener('click',runProcessReview);
$('filter-nodes').addEventListener('input',renderDirectory);
$('flat').setAttribute('aria-pressed',String(flat));
$('flat').addEventListener('click',()=>{
  flat=!flat;
  $('flat').setAttribute('aria-pressed',String(flat));
  scene.flat(flat);
});
for (const [id,update] of Object.entries({
  left:()=>scene.turn(-.3),right:()=>scene.turn(.3),'zoom-in':()=>scene.scale(.12),'zoom-out':()=>scene.scale(-.12),reset:()=>{scene.reset();if(current==='cerebro')focusChip('');}
})) $(id).addEventListener('click',update);
window.addEventListener('hashchange',route);
route();
announce('Selecione Atualizar verificações para consultar os dados públicos.');
