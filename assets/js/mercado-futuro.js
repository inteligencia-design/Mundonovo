(() => {
  const $ = id => document.getElementById(id);
  const fmt = n => Number.isFinite(n) ? n.toLocaleString('pt-BR',{maximumFractionDigits:2}) : '—';
  const labels = {naive:'Último valor',mean:'Média móvel',drift:'Deriva',seasonal:'Sazonal'};
  const status = {estimated:'Projeção de referência',stale:'Série desatualizada',insufficient:'Histórico insuficiente',needs_review:'Tipo de cotação a validar'};
  const el = (tag,text) => {const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
  const svg = (tag,attrs) => {const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;};
  function chart(asset) {
    const c=$('chart');c.replaceChildren();
    const hist=(asset.history||[]).filter(p=>p.date>=new Date(Date.now()-183*86400000).toISOString().slice(0,10));
    const future=(asset.horizons||[]).filter(h=>h.status==='estimated');
    if(!hist.length){c.append(svg('text',{x:30,y:50,fill:'#bbb'}));c.lastChild.textContent='Sem histórico recente para o gráfico.';return;}
    const time=s=>Date.parse(s), dates=[...hist.map(p=>time(p.date)),...future.map(p=>time(p.target))];
    const vals=[...hist.map(p=>p.value),...future.flatMap(p=>[p.lower,p.upper,p.central])];
    const xmin=Math.min(...dates),xmax=Math.max(...dates),lo=Math.min(...vals),hi=Math.max(...vals);
    const x=d=>75+(time(d)-xmin)/Math.max(1,xmax-xmin)*800;
    const y=v=>275-(v-lo)/Math.max(hi-lo,Math.abs(hi)*.01,1e-8)*240;
    for(let i=0;i<5;i++){const v=lo+(hi-lo)*i/4,yy=y(v);c.append(svg('line',{x1:75,x2:875,y1:yy,y2:yy,stroke:'#ffffff22'}));const t=svg('text',{x:67,y:yy+4,fill:'#bbc2c4','font-size':12,'text-anchor':'end'});t.textContent=fmt(v);c.append(t);}
    const line=(points,key,col,dash='')=>c.append(svg('polyline',{points:points.map(p=>x(p.date)+','+y(p[key])).join(' '),fill:'none',stroke:col,'stroke-width':2.5,'stroke-dasharray':dash,'stroke-linejoin':'round'}));
    if(future.length){const last=hist.at(-1),upper=[last,...future.map(p=>({date:p.target,value:p.upper}))],lower=[last,...future.map(p=>({date:p.target,value:p.lower}))];c.append(svg('polygon',{points:[...upper,...lower.reverse()].map(p=>x(p.date)+','+y(p.value)).join(' '),fill:'#d9b76b44'}));line([last,...future.map(p=>({date:p.target,value:p.central}))],'value','#fff','7 5');}
    line(hist,'value','#e4c58d');
    for(const d of [hist[0].date,...future.map(p=>p.target)]){const t=svg('text',{x:x(d),y:305,fill:'#bbc2c4','font-size':12,'text-anchor':'middle'});t.textContent=d.slice(0,7);c.append(t);}
  }
  function show(a) {
    $('title').textContent=a.name+' · '+a.unit;$('status').textContent=status[a.status]||'Sem dados';
    $('source').replaceChildren(document.createTextNode('Referência: '+(a.last_date||'—')+' · '+a.source+' '));
    if(a.source_url&&/^https:\/\//.test(a.source_url)){const link=el('a','Consultar fonte');link.href=a.source_url;link.target='_blank';link.rel='noopener noreferrer';$('source').append(link);}
    if(a.refresh_error)$('source').append(document.createTextNode(' · Última consulta externa falhou.'));
    $('metrics').replaceChildren();
    for(const [label,value] of [['Última observação',fmt(a.last_value)],...a.horizons.filter(h=>h.status==='estimated').map(h=>[h.days+' dias',fmt(h.central)])]){const n=el('div');n.className='metric';n.append(el('small',label),el('strong',value));$('metrics').append(n);}
    $('rows').replaceChildren();
    for(const h of a.horizons){const tr=el('tr');for(const v of [h.days+' dias',fmt(h.lower),fmt(h.central),fmt(h.upper),labels[h.method]||'—',h.status==='estimated'?h.origins+' origens · MAE '+fmt(h.mae):'Dados insuficientes'])tr.append(el('td',v));$('rows').append(tr);}
    if(!a.horizons.length){const tr=el('tr');const td=el('td','Sem projeção disponível para esta série.');td.colSpan=6;tr.append(td);$('rows').append(tr);}
    $('validation').replaceChildren();
    const pct=n=>Number.isFinite(n)?fmt(n*100)+'%':'—';
    for(const h of a.horizons.filter(h=>h.status==='estimated')){
      const tr=el('tr');
      for(const value of [h.days+' dias',fmt(h.rmse),fmt(h.mase),pct(h.wape),fmt(h.bias),pct(h.direction_accuracy),pct(h.calibration_coverage)])tr.append(el('td',value));
      $('validation').append(tr);
    }
    if(!$('validation').children.length){const tr=el('tr');const td=el('td','Sem métricas disponíveis.');td.colSpan=7;tr.append(td);$('validation').append(tr);}
    chart(a);
    for(const b of $('assets').children)b.setAttribute('aria-pressed',String(b.dataset.id===a.id));
  }
  fetch(new URL('data/mercado-futuro.json',document.baseURI),{cache:'no-cache',signal:AbortSignal.timeout(15000)}).then(r=>{if(!r.ok)throw Error();return r.json();}).then(d=>{
    if(!Array.isArray(d.assets)||!d.assets.length)throw Error();
    $('stamp').textContent='Análise gerada em '+new Date(d.generated_at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})+' · horário de Brasília';
    for(const a of d.assets){const b=el('button',a.name);b.type='button';b.dataset.id=a.id;b.onclick=()=>show(a);$('assets').append(b);}show(d.assets[0]);
  }).catch(()=>{$('stamp').textContent='Análise indisponível. Verifique a última execução diária.';});
})();
