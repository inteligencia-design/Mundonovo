(() => {
  const $ = id => document.getElementById(id);
  const fmt = n => Number.isFinite(n) ? n.toLocaleString('pt-BR',{maximumFractionDigits:2}) : '—';
  const pct = n => Number.isFinite(n) ? (n>0?'+':'')+fmt(n)+'%' : '—';
  const el = (tag,text,cls) => {const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
  const svg = (tag,attrs={}) => {const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;};
  const text = (x,y,value,anchor='start') => {const n=svg('text',{x,y,fill:'#aebbc0','font-size':11,'text-anchor':anchor});n.textContent=value;return n;};
  const time = s => Date.parse(s);
  const dateLabel = s => {const [y,m,d]=s.split('-');return d+'/'+m+'/'+y;};
  const tone = n => n>0?'up':n<0?'down':'flat';
  const state = {assets:[],regions:[],news:[],asset:null,region:null,days:90};
  const categories = {'usd-brl':'Câmbio','usd-myr':'Câmbio',fcpo:'Óleo de palma',brent:'Petróleo',wti:'Petróleo','soja-maringa':'Soja','soja-usda':'Soja','oleo-soja':'Soja'};
  let newsSignature='', newsPaused=false;
  const newsViewport=$('market-news');
  function sizeNewsTrack(){
    const track=newsViewport.querySelector('.news-track');
    const group=track?.querySelector('.news-group');
    if(!track||!group)return;
    const moving=group.getBoundingClientRect().width>newsViewport.clientWidth+1;
    track.classList.toggle('is-moving',moving);
    if(moving)track.style.setProperty('--news-duration',Math.max(18,group.getBoundingClientRect().width/32)+'s');
  }
  if('ResizeObserver' in window)new ResizeObserver(sizeNewsTrack).observe(newsViewport);
  else window.addEventListener('resize',sizeNewsTrack);
  $('news-pause').addEventListener('click',()=>{
    newsPaused=!newsPaused;
    newsViewport.classList.toggle('is-paused',newsPaused);
    $('news-pause').setAttribute('aria-pressed',String(newsPaused));
    $('news-pause').textContent=newsPaused?'Retomar':'Pausar';
    newsViewport.scrollLeft=0;
  });
  function renderNews(){
    const now=Date.now(),category=categories[state.asset?.id];
    const related=new Set([category,'Comércio exterior','Logística','Conflitos Internacionais','Economia Brasileira','Mercado Financeiro Global','Câmbio']);
    const seen=new Set();
    const items=state.news.filter(n=>{
      const published=Date.parse(n.published_at);
      return related.has(n.category)&&/^https:\/\//.test(n.url||'')&&
        Number.isFinite(published)&&published<=now&&published>=now-48*3600000&&(n.title_pt||n.title_original);
    }).sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at)).filter(n=>{
      const key=(n.title_pt||n.title_original).trim().toLocaleLowerCase('pt-BR');
      if(seen.has(key))return false;seen.add(key);return true;
    }).slice(0,20);
    const signature=JSON.stringify(items.map(n=>[n.id||n.url,n.image?.url,n.image?.kind,n.image?.relevance_score]));
    if(signature===newsSignature&&newsViewport.childNodes.length)return;
    newsSignature=signature;
    newsViewport.replaceChildren();
    if(!items.length){
      newsViewport.append(el('p','Nenhuma notícia das últimas 48 horas disponível no feed.','muted'));
      $('news-pause').hidden=true;return;
    }
    $('news-pause').hidden=false;
    const track=el('div',undefined,'news-track'),group=el('div',undefined,'news-group');
    for(const n of items){
      const card=el('article',undefined,'news-item'),link=el('a',n.title_pt||n.title_original);
      link.href=n.url;link.target='_blank';link.rel='noopener noreferrer';
      const image=n.image||{};
      const isPublisherImage=image.kind==='publisher';
      const imageFile=/^(?:\.\/)?data\/news-images\/([a-f0-9]+\.jpg)$/i.exec(image.url||'')?.[1];
      const localImage=imageFile&&(isPublisherImage||image.relevance_score==null||Number(image.relevance_score)>=30);
      let photo=null;
      if(localImage){
        const frame=el('div',undefined,'news-photo'),img=el('img');
        img.dataset.newsImage=imageFile;img.alt='';img.decoding='async';
        frame.append(img);card.append(frame);
        photo=el('small',undefined,'news-credit');
        if(isPublisherImage){
          photo.textContent='Imagem · '+(image.author||n.source||'Veículo da notícia');
        }else if(/^https:\/\/pixabay\.com\/photos\//i.test(image.page||'')){
          const credit=el('a','Pixabay'+(image.author?' · '+image.author:''));
          credit.href=image.page;credit.target='_blank';credit.rel='noopener noreferrer';
          photo.append(document.createTextNode('Imagem ilustrativa · '),credit,document.createTextNode(' · Afinidade temática '+image.relevance_score+'%'));
        }else photo.textContent='Imagem ilustrativa';
      }
      const published=new Date(n.published_at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
      const body=el('div',undefined,'news-body');
      body.append(link,el('small',(n.source||'Fonte')+' · '+published+' · '+n.category));
      if(photo)body.append(photo);
      card.append(body);group.append(card);
    }
    const copy=group.cloneNode(true);copy.setAttribute('aria-hidden','true');copy.inert=true;
    track.append(group,copy);
    newsViewport.append(track);
    for(const img of track.querySelectorAll('img[data-news-image]')){
      const file=img.dataset.newsImage;
      const primary='https://inteligencia-design.github.io/Mundonovo/data/news-images/'+file;
      const backup='https://raw.githubusercontent.com/inteligencia-design/Mundonovo/main/data/news-images/'+file;
      img.addEventListener('error',()=>{
        if(img.src===primary){img.src=backup;return;}
        img.closest('.news-item')?.querySelector('.news-credit')?.remove();
        img.closest('.news-photo')?.remove();
      });
      img.src=primary;
    }
    requestAnimationFrame(sizeNewsTrack);
  }
  const status = {estimated:'Projeção de referência',reference:'Estimativa com validação limitada',stale:'Série desatualizada',insufficient:'Histórico insuficiente',needs_review:'Tipo de cotação a validar'};
  const methods = {naive:'Último valor',mean:'Média móvel',drift:'Deriva',seasonal:'Sazonal',ensemble:'Combinação de modelos'};
  function renderCorrelations(a){
    const root=$('correlations');root.replaceChildren();
    if(a.status!=='estimated'){root.append(el('p','Série sem projeção validada para comparação.','muted'));return;}
    const pairs=[];
    for(const b of state.assets){
      if(a.id===b.id||b.status!=='estimated'||a.frequency!==b.frequency)continue;
      const other=new Map((b.history||[]).map(p=>[p.date,p.value]));
      const last=a.history?.at(-1);
      if(!last)continue;
      const common=a.history.filter(p=>time(p.date)>=time(last.date)-90*86400000&&other.has(p.date));
      if(common.length<21 || time(last.date)-time(common.at(-1).date)>10*86400000)continue;
      const x=[],y=[];
      for(let i=1;i<common.length;i++){
        x.push(Math.log(common[i].value/common[i-1].value));
        y.push(Math.log(other.get(common[i].date)/other.get(common[i-1].date)));
      }
      const mx=x.reduce((s,v)=>s+v,0)/x.length,my=y.reduce((s,v)=>s+v,0)/y.length;
      let cov=0,vx=0,vy=0;
      for(let i=0;i<x.length;i++){cov+=(x[i]-mx)*(y[i]-my);vx+=(x[i]-mx)**2;vy+=(y[i]-my)**2;}
      if(vx>0&&vy>0)pairs.push({name:b.name,r:cov/Math.sqrt(vx*vy),n:x.length});
    }
    pairs.sort((a,b)=>Math.abs(b.r)-Math.abs(a.r));
    for(const p of pairs.slice(0,4)){
      const card=el('div',undefined,'metric');card.append(el('small',p.name),el('strong',fmt(p.r)));
      const track=el('div',undefined,'corr-track'),bar=el('i');
      bar.style.left=(p.r<0?50+50*p.r:50)+'%';bar.style.width=(50*Math.abs(p.r))+'%';track.append(bar);
      card.append(track,el('small',p.n+' retornos comuns'));root.append(card);
    }
    if(!pairs.length)root.append(el('p','Amostra comum insuficiente para esta frequência.','muted'));
  }
  function change(history,days,frequency) {
    if(!history.length)return null;
    const last=history.at(-1), target=time(last.date)-days*86400000;
    const prior=history.findLast(p=>time(p.date)<=target);
    const tolerance={daily:7,weekly:10,monthly:35}[frequency]*86400000;
    return prior && target-time(prior.date)<=tolerance ? 100*(last.value/prior.value-1) : null;
  }
  function spark(history) {
    const n=svg('svg',{viewBox:'0 0 74 40',class:'spark','aria-hidden':'true'});
    const a=history.slice(-40);if(a.length<2)return n;
    const vals=a.map(p=>p.value),lo=Math.min(...vals),hi=Math.max(...vals);
    n.append(svg('polyline',{points:vals.map((v,i)=>(2+i/(vals.length-1)*70)+','+(35-(v-lo)/Math.max(hi-lo,1e-9)*30)).join(' '),fill:'none',stroke:'#e5c487','stroke-width':2,'stroke-linejoin':'round'}));
    return n;
  }
  function attachChartInspector(c, hist, future, x, y, xmin, xmax, unit) {
    const wrap=$('market-chart-wrap'),tip=$('chart-tip'),live=$('chart-live');
    const guide=svg('g',{'aria-hidden':'true','pointer-events':'none'});
    const vertical=svg('line',{y1:15,y2:222,stroke:'#e5c487','stroke-width':1.5,'stroke-dasharray':'5 4'});
    const horizontal=svg('line',{x1:66,x2:701,stroke:'#e5c487','stroke-width':1,'stroke-dasharray':'3 5',opacity:.7});
    const dot=svg('circle',{r:5,fill:'#e5c487',stroke:'#10171d','stroke-width':2});
    guide.append(vertical,horizontal,dot);guide.setAttribute('visibility','hidden');c.append(guide);
    const last=hist.at(-1), points=[...hist.map(p=>({...p,kind:'Histórico'})),
      ...future.map(p=>({date:p.target,value:p.central,lower:p.lower,upper:p.upper,kind:'Projeção'}))];
    const number=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:4});
    let index=-1, touch=false;
    const hide=()=>{guide.setAttribute('visibility','hidden');tip.hidden=true;index=-1;live.textContent='';};
    const show=(p,announce=false)=>{
      const px=x(p.date),py=y(p.value);
      vertical.setAttribute('x1',px);vertical.setAttribute('x2',px);
      horizontal.setAttribute('y1',py);horizontal.setAttribute('y2',py);
      dot.setAttribute('cx',px);dot.setAttribute('cy',py);guide.setAttribute('visibility','visible');
      const label=p.kind+' · '+dateLabel(p.date),value=number.format(p.value)+' '+unit;
      const title=el('small',label),strong=el('strong',value);
      tip.replaceChildren(title,strong);
      if(Number.isFinite(p.lower)&&Number.isFinite(p.upper)){
        tip.append(el('small','Faixa '+number.format(p.lower)+' – '+number.format(p.upper)));
      }
      tip.hidden=false;
      const matrix=c.getScreenCTM();if(!matrix)return;
      const pt=c.createSVGPoint();pt.x=px;pt.y=py;
      const screen=pt.matrixTransform(matrix),box=wrap.getBoundingClientRect();
      const left=screen.x-box.left,top=screen.y-box.top;
      const width=tip.offsetWidth,height=tip.offsetHeight;
      tip.style.left=Math.max(4,Math.min(box.width-width-4,left+14+width>box.width?left-width-14:left+14))+'px';
      tip.style.top=Math.max(4,Math.min(box.height-height-4,top-height-12))+'px';
      if(announce)live.textContent=label+', '+value+(p.lower!=null?', faixa '+number.format(p.lower)+' a '+number.format(p.upper):'');
    };
    const nearest=(arr,t)=>{
      let lo=0,hi=arr.length-1;
      while(lo<hi){const mid=(lo+hi)>>1;if(time(arr[mid].date)<t)lo=mid+1;else hi=mid;}
      return lo>0 && t-time(arr[lo-1].date)<time(arr[lo].date)-t?lo-1:lo;
    };
    const inspect=e=>{
      const matrix=c.getScreenCTM();if(!matrix)return;
      const pt=c.createSVGPoint();pt.x=e.clientX;pt.y=e.clientY;
      const local=pt.matrixTransform(matrix.inverse());
      const t=xmin+Math.max(0,Math.min(1,(local.x-66)/635))*(xmax-xmin);
      if(t<=time(last.date)||!future.length){
        index=nearest(points.slice(0,hist.length),t);show(points[index]);return;
      }
      const knots=[{date:last.date,value:last.value,lower:last.value,upper:last.value},
        ...future.map(h=>({date:h.target,value:h.central,lower:h.lower,upper:h.upper}))];
      let j=1;while(j<knots.length-1&&time(knots[j].date)<t)j++;
      const a=knots[j-1],b=knots[j],f=Math.max(0,Math.min(1,(t-time(a.date))/(time(b.date)-time(a.date)||1)));
      const mix=k=>a[k]+f*(b[k]-a[k]);
      const date=new Date(time(a.date)+f*(time(b.date)-time(a.date))).toISOString().slice(0,10);
      index=-1;show({date,value:mix('value'),lower:mix('lower'),upper:mix('upper'),kind:'Projeção interpolada'});
    };
    c.onpointermove=e=>{if(e.pointerType!=='touch'||touch)inspect(e);};
    c.onpointerdown=e=>{touch=e.pointerType==='touch';inspect(e);};
    c.onpointerleave=()=>{if(!touch)hide();};
    wrap.onkeydown=e=>{
      if(e.key==='Escape'){touch=false;hide();return;}
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
      e.preventDefault();touch=false;
      if(index<0)index=hist.length-1;
      index=e.key==='Home'?0:e.key==='End'?points.length-1:
        Math.max(0,Math.min(points.length-1,index+(e.key==='ArrowRight'?1:-1)));
      show(points[index],true);
    };
    wrap.onblur=()=>{touch=false;hide();};
    wrap.chartHide=()=>{touch=false;hide();};
  }
  function drawMarket(a) {
    const c=$('chart');c.replaceChildren();
    $('market-chart-wrap').chartHide?.();
    c.onpointermove=c.onpointerdown=c.onpointerleave=null;
    const last=a.history?.at(-1);
    const hist=(a.history||[]).filter(p=>last && time(p.date)>=time(last.date)-state.days*86400000);
    const future=(a.horizons||[]).filter(h=>['estimated','reference'].includes(h.status) && Number.isFinite(h.central));
    if(!hist.length){c.append(text(30,45,'Histórico indisponível'));return;}
    const dates=[...hist.map(p=>time(p.date)),...future.map(p=>time(p.target))];
    const values=[...hist.map(p=>p.value),...future.flatMap(p=>[p.lower,p.upper,p.central].filter(Number.isFinite))];
    const xmin=Math.min(...dates),xmax=Math.max(...dates),lo=Math.min(...values),hi=Math.max(...values);
    const x=d=>66+(time(d)-xmin)/Math.max(1,xmax-xmin)*635;
    const range=Math.max(hi-lo,Math.abs(hi)*.01,1e-9);
    const y=v=>222-(v-lo)/range*200;
    for(let i=0;i<=4;i++){
      const v=lo+range*i/4,yy=y(v);
      c.append(text(60,yy+4,fmt(v),'end'));
    }
    const coords=points=>points.map(p=>x(p.date)+','+y(p.value)).join(' ');
    const line=(points,color,dash='')=>c.append(svg('polyline',{points:coords(points),fill:'none',stroke:color,'stroke-width':2.5,'stroke-linejoin':'round','stroke-dasharray':dash}));
    if(future.length){
      let band=[{target:last.date,lower:last.value,upper:last.value}];
      function drawBand(){
        if(!band.length)return;
        const upper=band.map(p=>({date:p.target,value:p.upper}));
        const lower=band.map(p=>({date:p.target,value:p.lower}));
        if(band.length>1){
          c.append(svg('polygon',{points:coords([...upper,...lower.slice().reverse()]),fill:'#e5c48744'}));
          line(upper,'#e5c487','3 4');
          line(lower,'#e5c487','3 4');
        }else{
          line([lower[0],upper[0]],'#e5c487');
        }
        band=[];
      }
      for(const p of future){
        if(Number.isFinite(p.lower)&&Number.isFinite(p.upper)){
          band.push(p);
        }else{
          if(band.length>1||band[0]?.target!==last.date)drawBand();
          band=[];
        }
      }
      if(band.length)drawBand();
      line([last,...future.map(p=>({date:p.target,value:p.central}))],'#fff','6 4');
      c.append(svg('line',{x1:x(last.date),x2:x(last.date),y1:15,y2:222,stroke:'#78858a','stroke-dasharray':'3 4'}));
    }
    line(hist,'#e5c487');
    for(const d of [hist[0].date,...future.filter((_,i)=>i!==1).map(p=>p.target)])c.append(text(x(d),248,d.slice(5,7)+'/'+d.slice(2,4),'middle'));
    attachChartInspector(c,hist,future,x,y,xmin,xmax,a.unit);
  }
  function signal(label,value,description,amount) {
    const n=el('div',undefined,'signal'),v=el('strong',value,amount===undefined?'flat':tone(amount));
    n.append(v,el('span',label));
    if(description)n.append(el('small',description));
    return n;
  }
  function showAsset(a) {
    state.asset=a;
    for(const b of $('assets').children)b.setAttribute('aria-pressed',String(b.dataset.id===a.id));
    $('title').textContent=a.name+' · '+a.unit;
    $('source').replaceChildren(document.createTextNode(a.source+' · '+(a.last_date?dateLabel(a.last_date):'sem data')+' '));
    if(a.source_url && /^https:\/\//.test(a.source_url)){const link=el('a','Fonte');link.href=a.source_url;link.target='_blank';link.rel='noopener noreferrer';$('source').append(link);}
    if(a.refresh_error)$('source').append(document.createTextNode(' · Última consulta falhou'));
    $('status').textContent=(status[a.status]||'Sem dados')+' · Combinação de tendência amortecida, reversão à média e referência histórica. As faixas históricas indicativas têm validação limitada.';
    $('future-unit').textContent=a.unit+' · valores centrais estimados';
    const scenario=(a.horizons||[]).some(h=>h.band_method==='historical_scenario');
    $('band-note').textContent='Variações de cada limite em relação à última cotação disponível. '+(scenario?'Cenários históricos usam percentis de retornos em janelas sobrepostas e têm validação limitada.':'Faixas estimadas a partir dos erros históricos do modelo.');
    $('metrics').replaceChildren();
    $('horizons').replaceChildren();
    for(const days of [30,60,90,120]){
      const h=(a.horizons||[]).find(x=>x.days===days);
      const usable=h && ['estimated','reference'].includes(h.status) && Number.isFinite(h.central);
      const n=el('div',undefined,'metric');
      n.append(el('small',days+' dias'),el('strong',usable?fmt(h.central):'—'));
      if(usable){
        const label=(h.status==='reference'?'Validação limitada':methods[h.method]||'Modelo estimado')+' · '+pct(h.change_pct);
        n.append(el('small',label,'metric-note '+tone(h.change_pct)));
      }else n.append(el('small',status[a.status]||'Dados insuficientes','metric-note'));
      $('metrics').append(n);
      const tr=el('tr');
      tr.append(el('td',days+'d'));
      for(const value of [usable?h.lower:undefined,usable?h.central:undefined,usable?h.upper:undefined]){
        const cell=el('td',fmt(value));
        if(Number.isFinite(value)&&Number.isFinite(a.last_value)&&a.last_value>0){
          const delta=100*(value/a.last_value-1);
          cell.append(el('small',pct(delta),'metric-note '+tone(delta)));
        }
        tr.append(cell);
      }
      tr.append(el('td',usable?(h.band_method==='historical_scenario'?'Cenário histórico · '+h.band_samples+' janelas':h.status==='reference'?'Estimativa com validação limitada':methods[h.method]||'Estimado'):'—'));
      $('horizons').append(tr);
    }
    $('signals').replaceChildren();
    for(const days of [7,30,90]){
      const v=change(a.history||[],days,a.frequency);
      $('signals').append(signal('Variação '+days+'d',pct(v),null,v===null?0:v));
    }
    const hist=a.history||[],last=hist.at(-1);
    const recent=last?hist.filter(p=>time(p.date)>=time(last.date)-90*86400000):[];
    if(recent.length>=3){
      const vals=recent.map(p=>p.value),lo=Math.min(...vals),hi=Math.max(...vals);
      const n=signal('Faixa observada · 90d',fmt(lo)+' – '+fmt(hi));
      const bar=el('div',undefined,'bar'),fill=el('i');fill.style.width=(hi===lo?100:100*(last.value-lo)/(hi-lo))+'%';bar.append(fill);n.append(bar);$('signals').append(n);
      const returns=vals.slice(1).map((v,i)=>Math.log(v/vals[i]));
      const mean=returns.reduce((s,v)=>s+v,0)/returns.length;
      const sd=Math.sqrt(returns.reduce((s,v)=>s+(v-mean)**2,0)/(returns.length-1));
      const annual=100*sd*Math.sqrt({daily:252,weekly:52,monthly:12}[a.frequency]);
      $('signals').append(signal('Volatilidade anualizada',pct(annual),'Amostra dos últimos 90 dias.'));
    }
    $('validation').replaceChildren();
    for(const h of a.horizons.filter(h=>h.status==='estimated')){
      const tr=el('tr');for(const v of [h.days+'d',h.origins,fmt(h.mae),fmt(h.rmse),fmt(h.mase),pct(100*h.wape),fmt(h.bias),pct(100*h.direction_accuracy),pct(100*h.calibration_coverage)])tr.append(el('td',v));$('validation').append(tr);
    }
    drawMarket(a);
    renderNews();
    const crop=['fcpo'].includes(a.id)?'Palma':['soja-maringa','soja-usda','oleo-soja'].includes(a.id)?'Soja':'';
    if(crop && state.regions.length){$('crop').value=crop;renderRegions();}
  }
  function renderRegions(){
    const crop=$('crop').value,regions=state.regions.filter(r=>!crop||r.crop===crop);
    $('regions').replaceChildren();
    if(!regions.some(r=>r.id===state.region?.id))state.region=regions[0]||null;
    for(const r of regions){
      const b=el('button',undefined,'region');b.type='button';b.setAttribute('aria-pressed',String(r.id===state.region?.id));
      b.append(el('span',r.name),el('b',pct(r.stats?.rain_anomaly_pct)),el('small',r.crop+' · '+(r.last_date?dateLabel(r.last_date):'sem dados')+(r.status==='cached'?' · cache':'')));
      b.onclick=()=>{state.region=r;renderRegions();document.dispatchEvent(new CustomEvent('climate-region-selected',{detail:r.id}));};$('regions').append(b);
    }
    if(state.region)drawClimate(state.region);
  }
  const months=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
  function drawClimate(r){
    $('region-title').textContent=r.name;
    $('climate-stats').replaceChildren();
    const s=r.stats;
    $('climate-extra').textContent=s?'Chuva 7d · '+fmt(s.rain_last_7)+' mm | Maior sequência seca (<1 mm/dia) · '+fmt(s.dry_streak)+' dias | Extremos · '+fmt(s.min_c)+' a '+fmt(s.max_c)+' °C'+(s.solar_mean==null?'':' | Radiação média · '+fmt(s.solar_mean)+' MJ/m²/dia'):'';
    for(const [label,value] of [['Chuva · 30d',s?fmt(s.rain_mm)+' mm':'—'],['Temperatura',s?fmt(s.temp_c)+' °C':'—'],['Umidade relativa do solo',s?.soil_fraction!=null?fmt(s.soil_fraction*100)+'%':'—']]){
      const n=el('div',undefined,'metric');n.append(el('small',label),el('strong',value));$('climate-stats').append(n);
    }
    const c=$('climate-chart');c.replaceChildren();
    const days=r.history||[];
    if(!days.length){c.append(text(30,40,'Dados indisponíveis'));$('climate-note').textContent='Sem observações válidas.';return;}
    const max=Math.max(1,...days.map(d=>d.rain),...months.map(m=>r.baseline?.[m]?.rain||0));
    const x=i=>42+i*(558/days.length),y=v=>165-v/max*140;
    for(let i=0;i<=3;i++){const v=max*i/3,yy=y(v);c.append(svg('line',{x1:42,x2:600,y1:yy,y2:yy,stroke:'#354148'}),text(37,yy+4,fmt(v),'end'));}
    days.forEach((d,i)=>{const bar=svg('rect',{x:x(i)+2,y:y(d.rain),width:Math.max(2,558/days.length-4),height:165-y(d.rain),rx:2,fill:'#e5c487'});const title=svg('title');title.textContent=dateLabel(d.date)+' · '+fmt(d.rain)+' mm';bar.append(title);c.append(bar);});
    const norm=days.map((d,i)=>{const m=months[Number(d.date.slice(5,7))-1];return (x(i)+558/days.length/2)+','+y(r.baseline[m].rain);});
    c.append(svg('polyline',{points:norm.join(' '),fill:'none',stroke:'#fff','stroke-width':2,'stroke-dasharray':'5 3'}));
    c.append(text(42,190,dateLabel(days[0].date)),text(600,190,dateLabel(days.at(-1).date),'end'));
    $('climate-note').textContent='Chuva esperada no período '+fmt(s.expected_rain_mm)+' mm · anomalia '+pct(s.rain_anomaly_pct)+' · temperatura '+(s.temp_anomaly_c>=0?'+':'')+fmt(s.temp_anomaly_c)+' °C versus climatologia. '+s.days+' dias válidos. Ponto de grade aproximado.';
  }
  document.addEventListener('pointerdown',e=>{if(!$('market-chart-wrap').contains(e.target))$('market-chart-wrap').chartHide?.();});
  for(const b of $('period').querySelectorAll('button'))b.onclick=()=>{state.days=Number(b.dataset.days);for(const x of $('period').children)x.setAttribute('aria-pressed',String(x===b));if(state.asset)drawMarket(state.asset);};
  $('crop').onchange=renderRegions;
  document.addEventListener('climate-outlook-select',e=>{const r=state.regions.find(x=>x.id===e.detail);if(r){$('crop').value=r.crop;state.region=r;renderRegions();}});
  const load = path => fetch(new URL(path,document.baseURI),{cache:'no-cache',signal:AbortSignal.timeout(15000)}).then(r=>{if(!r.ok)throw Error();return r.json();});
  let busy=false, generated=0;
  function renderForecastInputs(assets) {
    const container=$('forecast-inputs');
    if(!container)return;
    const names={'usd-brl':'Dólar / real','fcpo':'Óleo de palma','brent':'Petróleo Brent','wti':'Petróleo WTI','soja-maringa':'Soja de Maringá','oleo-soja':'Óleo de soja'};
    const factors={trend_short:'A tendência recente do histórico',trend_long:'A tendência de prazo mais longo',reversion:'O retorno à média histórica',seasonal:'A sazonalidade do histórico'};
    const sources={'oleo-soja':'https://mymarketnews.ams.usda.gov/viewReport/3618'};
    const cards=assets.map(a=>{
      const card=el('article',undefined,'forecast-input');
      card.append(el('h3',names[a.id]||a.name));
      const period=a.last_date?(a.frequency==='weekly'?'semana até ':'')+dateLabel(a.last_date):'data indisponível';
      const quote=a.id==='usd-brl'&&Number.isFinite(a.last_value)?a.last_value.toLocaleString('pt-BR',{minimumFractionDigits:4,maximumFractionDigits:4}):fmt(a.last_value);
      const observed=el('p',undefined,'forecast-origin');
      observed.append(el('strong',quote+' '+a.unit+' · '+period),document.createTextNode(' · '+a.source));
      const url=a.source_url||sources[a.id];
      if(/^https:\/\//.test(url||'')){
        const link=el('a','Fonte');
        link.href=url;link.target='_blank';link.rel='noopener noreferrer';
        observed.append(document.createTextNode(' · '),link);
      }
      card.append(observed);
      const h=(a.horizons||[]).find(p=>p.days===90&&Number.isFinite(p.central));
      if(!h){
        card.append(el('p','Projeção de 90 dias indisponível.'));
        return card;
      }
      card.append(el('p','Projeção de 90 dias · '+fmt(h.central)+' '+a.unit+' ('+pct(h.change_pct)+')'));
      const changes=Object.entries(h.contributions_pp||{}).filter(([key,value])=>factors[key]&&Number.isFinite(value)&&value!==0);
      if(changes.length){
        const drivers=changes.filter(([,value])=>Math.sign(value)===Math.sign(h.change_pct));
        const lead=drivers.reduce((top,entry)=>Math.abs(entry[1])>Math.abs(top?.[1]??0)?entry:top,null);
        const balanced=Math.abs(h.change_pct)<0.25&&changes.some(([,v])=>v>0)&&changes.some(([,v])=>v<0);
        if(balanced){
          const up=changes.reduce((top,entry)=>entry[1]>(top?.[1]??0)?entry:top,null);
          card.append(el('p',factors[up[0]]+' aponta alta, mas os fatores de baixa quase anulam o avanço.'));
        }else if(lead){
          const pp=lead[1].toLocaleString('pt-BR',{maximumFractionDigits:2,signDisplay:'always'});
          const why=lead[0]==='reversion'?'A média histórica ficou '+(lead[1]>0?'acima':'abaixo')+' da última cotação e':factors[lead[0]];
          card.append(el('p',why+' foi o principal fator de '+(lead[1]>0?'alta':'queda')+' no modelo ('+pp+' p.p.).'));
        }
      }
      return card;
    });
    container.replaceChildren(...cards);
  }
  async function refreshMarkets(){
    if(busy)return;
    busy=true;
    try{
    // Os commits do coletor podem anteceder a publicação do GitHub Pages.
    const file='data/mercado-futuro.json?v='+Math.floor(Date.now()/300000);
    const results=await Promise.allSettled([load(file),load('https://raw.githubusercontent.com/inteligencia-design/Mundonovo/main/'+file)]);
    const d=results.map(r=>r.value).filter(x=>x?.assets?.length && Number.isFinite(Date.parse(x.generated_at)))
      .sort((a,b)=>Date.parse(b.generated_at)-Date.parse(a.generated_at))[0];
    if(!d)throw Error();
    const stamp=Date.parse(d.generated_at);
    if(!Number.isFinite(stamp)||!d.assets?.length)throw Error();
    if(stamp<generated)return;
    $('stamp').textContent='Projeções calculadas em '+new Date(stamp).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})+' (Brasília). Cada ativo mostra a data da última cotação disponível.';
    if(stamp===generated)return;
    const selected=state.asset?.id;
    $('assets').replaceChildren();
    state.assets=(d.assets||[]).filter(a=>!["usd-myr","soja-usda"].includes(a.id));
    for(const a of state.assets){
      const b=el('button',undefined,'market');b.type='button';b.dataset.id=a.id;
      const v=change(a.history||[],30,a.frequency);
      b.append(el('small',a.name+' · '+(a.last_date?((a.frequency==='weekly'?'semana até ':'')+dateLabel(a.last_date)):'sem data')),el('strong',a.id==='usd-brl'&&a.last_value!=null?Number(a.last_value).toLocaleString('pt-BR',{minimumFractionDigits:4,maximumFractionDigits:4}):fmt(a.last_value)),el('small',pct(v)+' · 30d',tone(v)),spark(a.history||[]));
      if(a.refresh_error)b.append(el('small','Cotação mantida após falha na coleta'));
      b.onclick=()=>showAsset(a);$('assets').append(b);
    }
    renderForecastInputs(state.assets);
    if(state.assets.length)showAsset(state.assets.find(a=>a.id===selected)||state.assets[0]);
    generated=stamp;
    }catch{
      if(!generated&&$('forecast-inputs'))$('forecast-inputs').textContent='Base das projeções indisponível.';
      $('stamp').textContent=generated?'Falha na consulta · análise mantida de '+new Date(generated).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'Análise de mercado indisponível.';
    }finally{busy=false;}
  }
  refreshMarkets();
  setInterval(()=>{if(!document.hidden)refreshMarkets();},300000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshMarkets();});
  load('data/mercado-clima.json').then(d=>{
    state.regions=d.regions||[];
    const cached=state.regions.filter(r=>r.status!=='ok').length;
    for(const r of state.regions){
      const b=el('button',undefined,'climate-chip');b.type='button';
      b.append(el('span',r.name),el('b',pct(r.stats?.rain_anomaly_pct)));
      b.onclick=()=>{$('crop').value=r.crop;state.region=r;renderRegions();document.dispatchEvent(new CustomEvent('climate-region-selected',{detail:r.id}));$('climate-detail').scrollIntoView({behavior:'smooth',block:'start'});};
      $('climate-quick').append(b);
    }
    $('climate-stamp').replaceChildren(document.createTextNode('NASA POWER · base '+d.baseline_period+' · dados por ponto, sujeitos a atraso. '));
    const a=el('a','Metodologia');a.href=d.source_url;a.target='_blank';a.rel='noopener noreferrer';$('climate-stamp').append(a);
    if(state.asset && ['fcpo','soja-maringa','soja-usda','oleo-soja'].includes(state.asset.id))$('crop').value=state.asset.id==='fcpo'?'Palma':'Soja';
    renderRegions();
  }).catch(()=>{$('climate-stamp').textContent='Dados climáticos indisponíveis. Consulte a próxima atualização.';});
  let newsUpdated='',newsLoading=false;
  async function refreshNews(){
    if(newsLoading)return;
    newsLoading=true;
    try{
      const d=await load('data/market-news.json');
      if(d.updated_at_utc!==newsUpdated){
        newsUpdated=d.updated_at_utc;state.news=d.news||[];
      }
      $('news-stamp').textContent=newsUpdated?'Coleta: '+new Date(newsUpdated).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'';
      renderNews();
    }catch{
      $('news-stamp').textContent='Falha na atualização do feed';
      if(!state.news.length)$('market-news').textContent='Feed de notícias indisponível.';
      else renderNews();
    }finally{newsLoading=false;}
  }
  refreshNews();
  setInterval(refreshNews,10*60*1000);
  setInterval(renderNews,60*1000);
})();
