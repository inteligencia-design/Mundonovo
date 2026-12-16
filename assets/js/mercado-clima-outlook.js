(() => {
  const $ = id => document.getElementById(id);
  const root = $('climate-outlook');
  if (!root) return;
  const ns = 'http://www.w3.org/2000/svg';
  const make = (tag, attrs = {}) => {
    const n = document.createElementNS(ns, tag);
    Object.entries(attrs).forEach(([k,v]) => n.setAttribute(k,v));
    return n;
  };
  const fmt = (v, digits=1) => Number.isFinite(v) ? v.toLocaleString('pt-BR',{maximumFractionDigits:digits}) : '—';
  const load = path => fetch(new URL(path,document.baseURI),{cache:'no-cache',signal:AbortSignal.timeout(20000)})
    .then(r=>{if(!r.ok)throw Error();return r.json();});
  const metricNames = {rain_mm:'Chuva acumulada (mm)',temp_c:'Temperatura média (°C)',soil:'Umidade da zona radicular (índice 0–1)'};
  const unit = {rain_mm:'mm',temp_c:'°C',soil:'índice'};
  let regions=[],paths=[],selected=null;
  const horizon = r => r.horizons.find(h=>h.days===Number($('outlook-period').value));
  const point = r => [(r.lon+180)*2,(90-r.lat)*2];
  const views = {world:[0,30,720,260],brasil:[200,165,110,95],para:[258,179,20,17]};
  function choose(id, notify=true) {
    if (!regions.some(r=>r.id===id)) return;
    selected=id;
    $('outlook-region').value=id;
    if(notify) document.dispatchEvent(new CustomEvent('climate-outlook-select',{detail:id}));
    render();
  }
  function render() {
    if(!regions.length)return;
    const svg=$('outlook-map-svg'), metric=$('outlook-variable').value;
    const zoom=$('outlook-zoom').value, view=views[zoom];
    svg.style.setProperty('--dot-stroke', zoom==='para'?'.08':zoom==='brasil'?'.3':'1');
    svg.setAttribute('viewBox',view.join(' '));
    svg.replaceChildren();
    for(const path of paths) svg.append(make('path',{d:path,fill:'#34433e',stroke:'#68705b','stroke-width':zoom==='para'?.06:zoom==='brasil'?.18:.35}));
    const values=regions.map(r=>horizon(r)?.[metric]).filter(Number.isFinite);
    const lo=Math.min(...values),hi=Math.max(...values);
    const radius=zoom==='para'?.35:zoom==='brasil'?1.1:2.6;
    for(const r of [...regions].sort((a,b)=>Number(a.id===selected)-Number(b.id===selected))) {
      const [x,y]=point(r),v=horizon(r)?.[metric];
      const t=Number.isFinite(v)?(hi===lo?.5:(v-lo)/(hi-lo)):0;
      const fill=Number.isFinite(v)?'hsl('+Math.round(195-155*t)+' 72% 55%)':'#777';
      const dot=make('circle',{cx:x,cy:y,r:radius*(r.id===selected?1.5:1),fill,
        class:'climate-dot',tabindex:0,role:'button','aria-label':r.name+' · '+fmt(v,3)+' '+unit[metric]});
      const title=make('title');title.textContent=r.name+' · '+fmt(v,3)+' '+unit[metric];dot.append(title);
      dot.onclick=()=>choose(r.id);
      dot.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();choose(r.id);}};
      svg.append(dot);
    }
    const r=regions.find(x=>x.id===selected)||regions[0];
    if(r) {
      const [x,y]=point(r),size=zoom==='para'?.46:zoom==='brasil'?1.5:3.6;
      if(x>=view[0]&&x<=view[0]+view[2]&&y>=view[1]&&y<=view[1]+view[3]){
        const label=make('text',{x:x+radius*1.7,y:y-radius,'font-size':size,fill:'#fff2ce',
          stroke:'#142126','stroke-width':size*.18,'paint-order':'stroke'});
        label.textContent=r.name.replace('Pará · ','');svg.append(label);
      }
      $('outlook-title').textContent=r.name+' · próximos dias';
      $('outlook-rows').replaceChildren();
      for(const h of r.horizons) {
        const tr=document.createElement('tr');
        if(h.days===Number($('outlook-period').value))tr.style.color='#e5c487';
        for(const value of [h.days+'d',fmt(h.rain_mm)+' mm',fmt(h.temp_c)+' °C',fmt(h.soil,3)]){
          const td=document.createElement('td');td.textContent=value;tr.append(td);
        }
        $('outlook-rows').append(tr);
      }
    }
    $('outlook-legend').textContent=metricNames[metric]+' · escala dos pontos: '+fmt(lo,3)+' a '+fmt(hi,3)+'. Selecione um ponto ou uma região.';
  }
  Promise.all([load('data/mercado-clima-outlook.json'),load('data/climate-map.json')]).then(([d,map])=>{
    regions=d.regions||[];paths=map.paths||[];
    const select=$('outlook-region');
    for(const r of regions){const o=document.createElement('option');o.value=r.id;o.textContent=r.name;select.append(o);}
    selected=regions[0]?.id;select.value=selected||'';
    $('outlook-source').textContent='NASA POWER · normais 1991–2020 · cenário iniciado em '+d.start+'.';
    for(const id of ['outlook-variable','outlook-period'])$(id).onchange=render;
    $('outlook-zoom').onchange=()=>{
      if($('outlook-zoom').value==='para'&&!selected?.startsWith('pa-')) choose('pa-tailandia');
      else render();
    };
    select.onchange=()=>choose(select.value);
    document.addEventListener('climate-region-selected',e=>choose(e.detail,false));
    render();
  }).catch(()=>{$('outlook-source').textContent='Mapa ou cenários indisponíveis no momento.';});
})();
