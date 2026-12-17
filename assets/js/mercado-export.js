(() => {
  'use strict';
  const root = new URL('../../', document.currentScript.src);
  const sizes = { story: [1080,1920,'Diário · Stories'], square: [1080,1080,'Semanal · Quadrado'] };
  const day = (d = new Date()) => new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
  const br = s => /^\d{4}-\d\d-\d\d/.test(s||'') ? s.slice(0,10).split('-').reverse().join('/') : 'sem data';
  const shift = (s,n) => {const d=new Date(s+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
  const num = (n,d=2) => Number.isFinite(n) ? n.toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d}) : '—';
  const safeUrl = s => {try {if(typeof s!=='string'||!s)return '';if(s.startsWith('data:image/jpeg;base64,'))return s;const u=new URL(s,root);return u.origin===root.origin || u.protocol==='https:' ? u.href : '';}catch{return '';}};
  async function json(path) {
    const r=await fetch(new URL(path,root),{cache:'no-cache',signal:AbortSignal.timeout(20000)});
    if(!r.ok)throw Error(path);return r.json();
  }
  const productionStyles={"story":{"title":"Boletim Diário","layoutSettings":{"backgroundBrightness":150,"logoWidth":278,"titleFont":78,"labelFont":24,"valueFont":36,"priceFont":37,"sourceFont":19,"axisFont":15,"summaryTitleFont":28,"summaryFont":25,"chartWidth":485,"newsWidth":485,"chartHeight":304,"summaryWidth":984,"summaryHeight":205},"accent":"#e8c98e","textColor":"#ffffff","mutedColor":"#d3c9cc","cardColor":"#17171b","opacity":89,"summaryOpacity":62,"shade":0,"radius":28},"square":{"title":"Boletim Semanal","layoutSettings":{"backgroundBrightness":100,"logoWidth":196,"titleFont":51,"labelFont":19,"valueFont":23,"priceFont":23,"sourceFont":14,"axisFont":12,"summaryTitleFont":19,"summaryFont":19,"chartWidth":486,"newsWidth":486,"chartHeight":204,"summaryWidth":994,"summaryHeight":176},"accent":"#e8c98e","textColor":"#ffffff","mutedColor":"#d3c9cc","cardColor":"#17171b","opacity":89,"summaryOpacity":62,"shade":0,"radius":28}};
  // Seleção editorial de notícias que ainda não aparecem nos cartões.
  const normalize = t => String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const stop = new Set('a o as os de da do das dos e em no na nos nas para por com que um uma ao aos sobre mais diz apos'.split(' '));
  function tokens(t){return new Set(normalize(t).replace(/[^a-z0-9 ]/g,' ').split(/\s+/).filter(w=>w.length>2&&!stop.has(w)));}
  function similar(a,b){
    const x=tokens(a),y=tokens(b),common=[...x].filter(w=>y.has(w)).length;
    return common>=3 && common/Math.min(x.size,y.size)>=0.65;
  }
  function selectSummaries(items,cards,selected,start,end){
    const blocked=selected.filter(Boolean);
    const upper=cards.filter(c=>c.value).map(c=>c.value);
    const ranked=items.filter(n=>{
      const title=n.title_pt||n.title_original||'';
      if(!title||!n.url||n.source==='Palm Oil Economics'||blocked.some(b=>b.url===n.url||similar(title,b.title_pt||b.title_original)))return false;
      if(upper.some(t=>similar(title,t)))return false;
      // Evita repetir a variação de cotação exibida nos gráficos.
      const t=normalize(title);
      if(/^(futuros de oleo de palma|oleo de palma registra|cpo detem|dolar (a vista )?(fecha|termina)|brent (fecha|sobe|cai|reage)|petroleo recupera parte das perdas)/.test(t))return false;
      return true;
    }).map(n=>{
      const t=normalize(n.title_pt||n.title_original);
      const impact=({Alto:12,'Médio':7,Baixo:0})[n.impact]||0;
      const significance=/aprova|redu[cç]|exporta|estoque|juros|tarifa|reforma|imposto|acordo|safra|certifica|veto|suspende|recorde|regra|lei |taxa /.test(t)?4:0;
      const source=/Reuters|Agencia Brasil|Agencia Camara|Conab|Valor Economico|CNN Brasil|BCB|Aneel|ANP/i.test(normalize(n.source))?2:0;
      const inPeriod=day(new Date(n.published_at))>=start?2:0;
      return {n,score:impact+significance+source+inPeriod+(day(new Date(n.published_at))===end?4:0)};
    }).sort((a,b)=>b.score-a.score||Date.parse(b.n.published_at)-Date.parse(a.n.published_at));
    const out=[],chosen=[];
    for(const {n} of ranked){
      const title=n.title_pt||n.title_original;
      if(chosen.some(b=>b.url===n.url||similar(title,b.title_pt||b.title_original)))continue;
      const body=n.summary_pt||n.context_confirmed;
      const clean=title.replace(/\s+-\s+(Valor Econômico|Reuters|CNN Brasil)$/i,'');
      const text=body&&body.length<=145&&!similar(body,clean)?clean.replace(/[.!]$/,'')+' · '+body:clean;
      out.push({title,text,source:n.url,author:n.source});chosen.push(n);
      if(out.length===3)break;
    }
    while(out.length<3)out.push({text:'',source:''});
    return out;
  }
  async function load(format='story') {
    const end=day(),start=shift(end,format==='square'?-6:0);
    const [market,cpo,news,style,ptax,brentFeed]=await Promise.allSettled([
      json('data/mercado-futuro.json'),json('data/cpo-history.json'),json('data/market-news.json'),json('assets/boletins/'+format+'.json'),
      json('data/usd-brl-history.json'),json('data/brent-history.json')
    ]);
    const get = x => x.status==='fulfilled' ? x.value : {};
    const assets=get(market).assets||[],palm=get(cpo).latest,styles=get(style);
    Object.assign(styles,productionStyles[format]||{});
    const range=format==='square'?br(start)+' a '+br(end):br(end);
    function price(label,history,unit,source,detail,digits=2) {
      const valid=(history||[]).filter(x=>Number.isFinite(x.value)&&/^\d{4}-\d\d-\d\d$/.test(x.date)&&x.date<=end).sort((a,b)=>a.date.localeCompare(b.date));
      const period=valid.filter(x=>x.date>=start),last=valid.at(-1);
      if(!last)return {label,value:'Indisponível',detail,source};
      const plotted=format==='square'?(period.length>1?period:valid.slice(-7)):valid.slice(-2);
      const first=plotted[0];
      const change=first && first.date!==last.date && first.value>0 ? (last.value/first.value-1)*100 : null;
      return {label,value:num(last.value,digits)+' '+unit,detail:detail+' · '+br(last.date)+(format==='square'&&period.length<2?' · últimos registros':''),source,
        series:plotted.map(x=>x.value),change,quoteDate:last.date};
    }
    const palmHistory=(get(cpo).observations||[]).map(x=>({date:x.date,value:x.selected?.settlement_myr_per_tonne}));
    if(palm?.date&&!palmHistory.some(x=>x.date===palm.date))palmHistory.push({date:palm.date,value:palm.selected?.settlement_myr_per_tonne});
    const usd=assets.find(x=>x.id==='usd-brl'),brent=get(brentFeed);
    const usdHistory=(get(ptax).points||[]).map(x=>({date:x.time?.slice(0,10),value:x.value}));
    const palmMonth=palm?.selected?.contract_month;
    const months=['JAN','FEV','MAR','ABR','MAI','JUN','JUL','AGO','SET','OUT','NOV','DEZ'];
    const contract=/^\d{6}$/.test(palmMonth||'')?months[Number(palmMonth.slice(4))-1]+'/'+palmMonth.slice(2,4):'';
    const dollarCard=price('DÓLAR · USD/BRL',usdHistory.length?usdHistory:usd?.history,'BRL',
      get(ptax).source_url||usd?.source_url,'BCB · PTAX venda',4);
    const dollarLast=(usdHistory.length?usdHistory:usd?.history||[]).at(-1)?.value;
    if(Number.isFinite(dollarLast))dollarCard.value='R$ '+num(dollarLast,4);
    const cards=[
      price('PALMA · FCPO'+(contract?' '+contract:''),palmHistory,'MYR/t',palm?.source_url,'Bursa Malaysia',0),
      dollarCard
    ];
    const recent=(get(news).news||[]).filter(n=>{
      const t=Date.parse(n.published_at);
      if(!Number.isFinite(t)||t>Date.now()||!n.url)return false;
      const local=day(new Date(t));return local>=shift(end,-6)&&local<=end;
    }).sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at));
    const items=[...recent.filter(n=>day(new Date(n.published_at))>=start),
      ...recent.filter(n=>day(new Date(n.published_at))<start)];
    const used=new Set();
    function pick(pattern) {
      const n=items.find(x=>!used.has(x.id||x.url)&&pattern.test((x.category||'')+' '+(x.title_pt||x.title_original||'')));
      if(n)used.add(n.id||n.url);return n;
    }
    const selected=[pick(/gr[aã]os|soja|conab/i),pick(/petr[oó]leo|brent/i),pick(/pol[ií]tica|fiscal|or[cç]amento|economia brasileira/i)];
    for(let i=0;i<3;i++)if(!selected[i])selected[i]=pick(/./);
    function story(n,label) {
      if(!n)return {label,value:'Sem notícia no período',detail:'Fonte indisponível'};
      const img=n.image;
      return {label,value:n.title_pt||n.title_original||'',detail:(n.source||'Fonte')+' · '+br(day(new Date(n.published_at))),
        source:n.url,image:img?.kind==='publisher'?img.url:null,credit:img?.kind==='publisher'?img.author:null};
    }
    cards.push(story(selected[0],/gr[aã]os|soja|conab/i.test(selected[0]?.category||'')?'GRÃOS':(selected[0]?.category||'GRÃOS').toUpperCase()),story(selected[1],/petr[oó]leo|brent/i.test(selected[1]?.category||'')?'PETRÓLEO':(selected[1]?.category||'PETRÓLEO').toUpperCase()),
      price('PETRÓLEO · BRENT À VISTA',brent?.last_three||brent?.observations||brent?.history||((brent?.latest)?[brent.latest]:[]),'USD/barril',brent?.source_url,'EIA / FRED · spot',2),story(selected[2],selected[2]?(selected[2].category||'POLÍTICA / ECONOMIA').toUpperCase():'POLÍTICA / ECONOMIA'));
    const summaries=selectSummaries(items,cards,selected,start,end);

    cards.forEach(c=>{
      const ref=(styles.referenceImages||[]).find(r=>r.source&&r.source===c.source);
      if(ref){c.image=ref.image;c.credit=ref.credit;c.imageSource=ref.imageSource;c.license=ref.license;}
    });
    return {format,title:styles.title||(format==='square'?'Boletim Semanal':'Boletim Diário'),date:range,cards,summaries,style:styles,
      warnings:[market,cpo,news,style,ptax,brentFeed].some(x=>x.status==='rejected')?'Algumas fontes estão indisponíveis. Confira os campos antes de baixar.':''};
  }
  const cache=new Map();
  function image(path) {
    const url=safeUrl(path);if(!url)return Promise.resolve(null);
    if(!cache.has(url))cache.set(url,new Promise(resolve=>{
      const im=new Image();im.crossOrigin='anonymous';im.onload=()=>resolve(im);im.onerror=()=>resolve(null);im.src=url;
    }));
    return cache.get(url);
  }
  function box(ctx,x,y,w,h,r,fill,stroke) {
    ctx.beginPath();ctx.roundRect(x,y,w,h,Math.min(r,w/2,h/2));if(fill){ctx.fillStyle=fill;ctx.fill();}
    if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=2;ctx.stroke();}
  }
  function cover(ctx,im,x,y,w,h) {
    const k=Math.max(w/im.width,h/im.height),a=im.width*k,b=im.height*k;
    ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();ctx.drawImage(im,x+(w-a)/2,y+(h-b)/2,a,b);ctx.restore();
  }
  function wrap(ctx,text,x,y,w,lineH,max) {
    const lines=[];let line='';
    for(const word of String(text||'').split(/\s+/).filter(Boolean)){
      const next=line?line+' '+word:word;
      if(line&&ctx.measureText(next).width>w){lines.push(line);line=word;}else line=next;
    }
    if(line)lines.push(line);
    if(lines.length>max){lines.length=max;let last=lines[max-1];while(last&&ctx.measureText(last+'…').width>w)last=last.slice(0,-1);lines[max-1]=last+'…';}
    lines.forEach((l,i)=>ctx.fillText(l,x,y+i*lineH,w));return lines.length;
  }
async function render(canvas,format,data,layer='all') {
    const [W,H]=sizes[format]||sizes.story,story=format==='story',s=data.style||{};
    const l=s.layoutSettings||{},ctx=canvas.getContext('2d');
    canvas.width=W;canvas.height=H;
    const accent=s.accent||'#e8c98e',fg=s.textColor||'#fff',muted=s.mutedColor||'#d3c9cc';
    const cardColor=s.cardColor||'#17171b',opacity=(s.opacity??89)/100;
    const rgba=(hex,a)=>{const n=parseInt(hex.slice(1),16);return 'rgba('+((n>>16)&255)+','+((n>>8)&255)+','+(n&255)+','+a+')';};
    const font=(size,bold=false)=>{ctx.font=(bold?'bold ':'')+size+'px Arial, sans-serif';};
    const fit=(text,w,size)=>{font(size,true);while(size>10&&ctx.measureText(text).width>w)font(--size,true);return size;};
    const rounded=(x,y,w,h,r,fill,stroke=true)=>{
      ctx.beginPath();ctx.roundRect(x,y,w,h,Math.min(r,w/2,h/2));ctx.fillStyle=fill;ctx.fill();
      if(stroke){ctx.strokeStyle=accent;ctx.lineWidth=2;ctx.stroke();}
    };
    const clipped=(im,x,y,w,h,r=10)=>{
      if(!im||w<=0||h<=0)return;
      const k=Math.max(w/im.width,h/im.height),a=im.width*k,b=im.height*k;
      ctx.save();ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.clip();ctx.drawImage(im,x+(w-a)/2,y+(h-b)/2,a,b);ctx.restore();
    };
    if(layer!=='overlay'){
      ctx.fillStyle=s.bgColor||'#0a1820';ctx.fillRect(0,0,W,H);
      const bg=await image(s.backgroundImage);
      if(bg){ctx.save();ctx.filter='brightness('+(l.backgroundBrightness??100)+'%)';cover(ctx,bg,0,0,W,H);ctx.restore();}
      if(s.shade){ctx.fillStyle='rgba(0,0,0,'+s.shade/100+')';ctx.fillRect(0,0,W,H);}
    }
    if(layer==='background')return;
    const logo=await image('assets/mundonovo-trade-logo-oficial.svg');
    const logoW=l.logoWidth??(story?278:196),logoH=logoW*800/1130,logoY=story?118:12;
    if(s.showLogo!==false&&logo){
      if(s.plaque!==false)rounded((W-logoW)/2,logoY,logoW,logoH,12,'#f1f1ef',false);
      const pad=Math.min(10,logoW*.06);
      ctx.drawImage(logo,(W-logoW)/2+pad,logoY+pad,logoW-2*pad,logoH-2*pad);
    }
    const titleFont=l.titleFont??(story?78:51);
    const titleY=Math.max(story?374:145,(s.showLogo!==false?logoY+logoH:0)+titleFont+8);
    ctx.textAlign='center';ctx.fillStyle=fg;font(titleFont,true);ctx.fillText(data.title,W/2,titleY,W-70);ctx.textAlign='left';
    const top=Math.max(story?446:180,titleY+titleFont*.8+(story?12:0)),gap=story?22:14,newsH=story?311:205;
    const chartH=l.chartHeight??newsH,rows=[Math.max(chartH,newsH),newsH,Math.max(chartH,newsH)];
    const summaryH=l.summaryHeight??(story?205:176),available=H-(story?70:30)-top;
    const factor=Math.min(1,available/(rows.reduce((a,b)=>a+b,0)+gap*3+summaryH));
    const ys=[top,top+(rows[0]+gap)*factor,top+(rows[0]+rows[1]+gap*2)*factor];
    const pics=await Promise.all(data.cards.map(c=>c.image?image(c.image):null));
    data.cards.slice(0,6).forEach((c,i)=>{
      // Coluna esquerda para séries de preços, direita para notícias.
      const slot=[0,2,1,3,4,5][i],row=Math.floor(slot/2),chart=i===0||i===1||i===4;
      const w=Math.min(500,chart?(l.chartWidth??485):(l.newsWidth??485)),h=(chart?chartH:newsH)*factor;
      const slotX=43+(slot%2)*506,x=slotX+(486-w)/2,y=ys[row]+(rows[row]*factor-h)/2;
      rounded(x,y,w,h,s.radius??28,rgba(cardColor,opacity));
      ctx.save();ctx.beginPath();ctx.roundRect(x+2,y+2,w-4,h-4,Math.max(0,(s.radius??28)-2));ctx.clip();
      const pad=20,inner=w-2*pad,labelFont=l.labelFont??20,sourceFont=l.sourceFont??15;
      const pic=chart?null:pics[i],pw=pic?Math.min(w*.37,184):0,px=x+w-pad-pw;
      if(pic)clipped(pic,px,y+24,pw,Math.max(20,h-48));
      const tw=inner-(pic?pw+14:0);
      ctx.fillStyle=accent;fit(c.label,tw,labelFont);ctx.fillText(c.label,x+pad,y+pad+labelFont,tw);
      if(chart){
        const priceFont=l.priceFont??25,vy=y+pad+labelFont+Math.max(22,priceFont*1.25);
        const change=s.showChange!==false&&Number.isFinite(c.change)?'Var. '+(c.change>=0?'+':'')+num(c.change,2)+'%':'';
        font(sourceFont,true);const changeW=change?ctx.measureText(change).width+12:0;
        ctx.fillStyle=fg;fit(c.value,Math.max(60,inner-changeW),priceFont);ctx.fillText(c.value,x+pad,vy);
        if(change){ctx.textAlign='right';ctx.fillStyle=c.change>=0?'#72cbb0':'#f49a82';font(sourceFont,true);ctx.fillText(change,x+w-pad,vy);ctx.textAlign='left';}
        const vals=(c.series||[]).filter(Number.isFinite),axis=l.axisFont??12,digits=i===0?0:i===1?4:2;
        if(s.showCharts!==false&&vals.length>1){
          const lo=Math.min(...vals),hi=Math.max(...vals),span=hi-lo||1;
          font(axis);const axisW=Math.max(38,ctx.measureText(num(hi,digits)).width+12);
          const gx=x+pad+axisW,gy=vy+Math.max(18,axis+5),gw=w-pad-(gx-x),gh=y+h-pad-sourceFont-8-gy;
          if(gh>12&&gw>20){
            ctx.strokeStyle=rgba(muted,.32);ctx.fillStyle=muted;ctx.lineWidth=1;ctx.setLineDash([3,5]);
            for(let j=0;j<3;j++){const yy=gy+j*gh/2;ctx.beginPath();ctx.moveTo(gx,yy);ctx.lineTo(gx+gw,yy);ctx.stroke();ctx.fillText(num(hi-span*j/2,digits),x+pad,yy+axis/3,axisW-5);}
            ctx.setLineDash([]);const pts=vals.map((v,j)=>[gx+j*gw/(vals.length-1),gy+gh-(v-lo)/span*gh]);
            const g=ctx.createLinearGradient(0,gy,0,gy+gh);g.addColorStop(0,rgba(accent,.23));g.addColorStop(1,rgba(accent,0));
            ctx.beginPath();pts.forEach(([a,b],j)=>j?ctx.lineTo(a,b):ctx.moveTo(a,b));ctx.lineTo(gx+gw,gy+gh);ctx.lineTo(gx,gy+gh);ctx.closePath();ctx.fillStyle=g;ctx.fill();
            ctx.beginPath();pts.forEach(([a,b],j)=>j?ctx.lineTo(a,b):ctx.moveTo(a,b));ctx.strokeStyle=accent;ctx.lineWidth=3;ctx.stroke();
            for(const j of [0,pts.length-1]){const [a,b]=pts[j];ctx.beginPath();ctx.arc(a,b,3.5,0,Math.PI*2);ctx.fillStyle=accent;ctx.fill();ctx.fillStyle=fg;font(axis+2,true);ctx.textAlign=j?'right':'left';ctx.fillText(num(vals[j],digits),a,b-7);ctx.textAlign='left';}
          }
        }
      }else{
        const vf=l.valueFont??23,vy=y+pad+labelFont+vf*1.3,sourceY=y+h-pad,lh=vf*1.15;
        ctx.fillStyle=fg;font(vf,true);const max=Math.max(1,Math.floor((sourceY-sourceFont-10-vy)/lh)+1);
        const lines=wrap(ctx,c.value,x+pad,vy,tw,lh,max);
        if(c.note){
          const ny=vy+(lines-1)*lh+sourceFont+5,count=Math.floor((sourceY-sourceFont-8-ny)/(sourceFont+3))+1;
          if(count>0){ctx.fillStyle=muted;font(sourceFont);wrap(ctx,c.note,x+pad,ny,tw,sourceFont+3,count);}
        }
        if(pic&&c.credit){ctx.fillStyle=fg;font(Math.max(9,sourceFont-8));wrap(ctx,c.credit,px+3,y+h-29,pw-6,12,1);}
      }
      ctx.fillStyle=muted;font(sourceFont);wrap(ctx,c.detail,x+pad,y+h-pad,inner,sourceFont+2,1);ctx.restore();
    });
    const sw=l.summaryWidth??984,sh=summaryH*factor,sx=(W-sw)/2,sy=top+(rows.reduce((a,b)=>a+b,0)+gap*3)*factor;
    rounded(sx,sy,sw,sh,s.radius??28,rgba(cardColor,(s.summaryOpacity??62)/100));
    const heading=sy+Math.min(story?96:35,sh*.35),sf=l.summaryFont??(story?25:19);
    ctx.fillStyle=accent;font(l.summaryTitleFont??(story?28:19),true);ctx.fillText('NOTÍCIAS E ACONTECIMENTOS',sx+26,heading,sw-52);
    let yy=heading+sf+12;const summaries=data.summaries.filter(t=>t.text).slice(0,3);
    summaries.forEach((item,i)=>{
      const rowH=(sy+sh-14-yy)/(summaries.length-i);if(rowH<10)return;
      ctx.fillStyle=accent;font(sf,true);ctx.fillText('•',sx+26,yy);
      const bodySize=Math.min(sf,Math.max(12,Math.floor(rowH*.85)));
      ctx.fillStyle=fg;font(bodySize);const max=Math.max(1,Math.floor(rowH/(bodySize*1.13)));
      if(max===1)ctx.fillText(item.text,sx+48,yy,sw-74);else wrap(ctx,item.text,sx+48,yy,sw-74,bodySize*1.13,max);
      yy+=rowH;
    });
    ctx.textAlign='right';ctx.fillStyle=accent;font(story?24:18);ctx.fillText(data.date,W-58,H-(story?24:12));ctx.textAlign='left';
  }
  function caption(data) {
    const lines=['🌐 Mundo Novo | '+data.title+' · '+data.date,''];
    data.cards.forEach(c=>{if(c.value&&c.value!=='Indisponível')lines.push(c.label+' · '+c.value+' ('+c.detail+')');});
    lines.push('','Notícias e acontecimentos · Resumo '+(data.format==='square'?'semanal':'diário'),...data.summaries.filter(s=>s.text).map(s=>'• '+s.text),'');
    const credits=data.cards.filter(c=>c.credit||c.imageSource).map(c=>[c.credit,c.imageSource,c.license].filter(Boolean).join(' · '));
    if(credits.length)lines.push('Créditos de imagem',...credits,'');
    lines.push('#MundoNovo #Mercado #Commodities');return lines.join('\n');
  }
  window.MundoNovoResumo={sizes,load,render,caption};
  const referenceModels={"story":{"title":"Boletim Diário","date":"16/12/2026","cards":[{"label":"PALMA · FCPO MAR/27","value":"4.459 MYR/t","detail":"Bursa Malaysia · ajustes de 15 a 16/12","series":[4389,4459],"change":1.59,"digits":0},{"label":"DÓLAR · USD/BRL","value":"R$ 5,7691","detail":"BCB · PTAX venda de 15 a 16/12","series":[5.7868,5.7691],"change":-0.31,"digits":4},{"label":"GRÃOS","value":"Commodities agrícolas caem em Chicago","detail":"CNN Brasil · 16/12/2026","photo":"grain"},{"label":"PETRÓLEO","value":"Petróleo recupera parte das perdas","detail":"Valor Econômico · 16/12/2026","photo":"oil"},{"label":"PETRÓLEO · BRENT FUTURO","value":"US$ 86,18/barril","detail":"Reuters · fechamentos de 15 e 16/12","series":[83.17,86.18],"change":3.62,"digits":2},{"label":"POLÍTICA BRASILEIRA","value":"Orçamento de 2027 em pauta","note":"Sessão em 17/12. Votação depende do aval da comissão.","detail":"Agência Câmara · 16/12/2026","photo":"politics","credit":"Jonas Pereira/Agência Senado"}],"summary":["Agro · Palma +1,59%; embarques malaios com alta estimada de 2,6% a 6,1%; grãos em baixa.","Petróleo · Brent +3,62% e WTI +2,97% após queda dos estoques dos EUA.","Brasil · À vista R$ 5,7773; PTAX R$ 5,7691 (−0,31%); Orçamento na pauta de 17/12."]},"square":{"title":"Boletim Semanal","date":"10 a 16/12/2026","cards":[{"label":"PALMA · FCPO MAR/27","value":"4.459 MYR/t","detail":"Bursa Malaysia · 10 a 16/12","series":[4352,4348,4376,4389,4459],"change":2.46,"digits":0},{"label":"DÓLAR · USD/BRL","value":"R$ 5,7691","detail":"BCB · PTAX venda de 10 a 16/12","series":[5.7344,5.7407,5.7686,5.7868,5.7691],"change":0.61,"digits":4},{"label":"GRÃOS","value":"Conab estima 365,3 milhões t de grãos","detail":"Conab · 15/12/2026","photo":"grain"},{"label":"PETRÓLEO","value":"Brent reage após mínima de 4 meses","detail":"Reuters · 15 e 16/12/2026","photo":"oil"},{"label":"PETRÓLEO · BRENT FUTURO","value":"US$ 86,18/barril","detail":"Reuters / AP · 10 a 16/12","series":[90.18,84.77,84.78,83.17,86.18],"change":-4.44,"digits":2},{"label":"POLÍTICA BRASILEIRA","value":"Ajuste fiscal é promulgado","detail":"Agência Câmara · 11/12/2026","photo":"politics","credit":"Jonas Pereira/Agência Senado"}],"summary":["Fiscal · Congresso promulgou o ajuste fiscal. Orçamento de 2027 segue na pauta de 17/12.","Juros · Ata do Copom sinaliza desaceleração da atividade e pressão inflacionária.","Comércio · Brasil e Canadá abriram negociações para um acordo de livre comércio.","Palma · Malásia reduz para 9,5% o imposto de exportação do óleo bruto em janeiro."]}};
  const referenceSummaries={
    story:[
      {text:'Energia · Aneel aprova redução de 27,7% na tarifa de Itaipu para 2027.',source:'https://valor.globo.com/brasil/noticia/2026/12/16/aneel-aprova-reduo-de-277-pontos-percentuais-na-tarifa-de-itaipu-para-2027.ghtml',author:'Valor Econômico'},
      {text:'Comércio · Setor alerta que lei da UE pode afetar preços da soja exportada.',source:'https://www.cnnbrasil.com.br/agro/lei-da-ue-cria-duas-sojas-e-ameaca-premio-no-porto-alerta-setor/',author:'CNN Brasil'},
      {text:'Biocombustíveis · ANP aprova regras para certificação de combustível de aviação.',source:'https://valor.globo.com/brasil/noticia/2026/12/16/anp-aprova-regras-para-certificao-de-biocombustvel-para-aviao.ghtml',author:'Valor Econômico'}
    ],
    square:[
      {text:'Palma · Estoques da Malásia atingem recorde de 3,7 milhões de toneladas.',source:'https://ukragroconsult.com/en/news/malaysias-palm-oil-stocks-reach-a-record-3-7-mln-tons/',author:'UkrAgroConsult'},
      {text:'Energia · Aneel aprova redução de 27,7% na tarifa de Itaipu para 2027.',source:'https://valor.globo.com/brasil/noticia/2026/12/16/aneel-aprova-reduo-de-277-pontos-percentuais-na-tarifa-de-itaipu-para-2027.ghtml',author:'Valor Econômico'},
      {text:'Comércio · Setor alerta que lei da UE pode afetar preços da soja exportada.',source:'https://www.cnnbrasil.com.br/agro/lei-da-ue-cria-duas-sojas-e-ameaca-premio-no-porto-alerta-setor/',author:'CNN Brasil'}
    ]
  };
  async function loadReference(format){
    const style=await json('assets/boletins/'+format+'.json');
    Object.assign(style,productionStyles[format]||{});
    const model=structuredClone(referenceModels[format]);
    const photoIndex={grain:0,oil:1,politics:2};
    model.cards.forEach(c=>{
      const ref=style.referenceImages?.[photoIndex[c.photo]];
      if(ref){c.image=ref.image;c.credit=c.credit||ref.credit;c.imageSource=ref.imageSource;c.license=ref.license;}
    });
    return {...model,format,style,summaries:structuredClone(referenceSummaries[format]),warnings:'Modelo salvo de 16/12/2026.'};
  }
  const button=document.getElementById('export-summary');if(!button)return;
  const dialog=document.createElement('dialog');dialog.className='summary-dialog';
  dialog.innerHTML='<div class="summary-head"><h2>Boletins de mercado</h2><button type="button" data-close>Fechar</button></div><label>Formato <select data-format><option value="story">Diário · 1080 × 1920</option><option value="square">Semanal · 1080 × 1080</option></select></label><label>Conteúdo <select data-mode><option value="reference">Modelo ajustado · 16/12/2026</option><option value="live">Dados atualizados</option></select></label><div class="summary-actions"><button type="button" data-background>Trocar fundo</button><button type="button" data-restore>Restaurar fundo</button><input type="file" data-background-file accept="image/jpeg,image/png,image/webp" hidden></div><small>Somente o fundo será alterado.</small><canvas data-preview style="display:block;max-width:100%;max-height:48vh;width:auto;height:auto;margin:auto"></canvas><details><summary>Editar título, cartões e resumos</summary><div data-fields></div></details><div class="summary-actions"><button type="button" data-download>Baixar PNG</button><button type="button" data-copy>Copiar legenda</button><button type="button" data-text>Baixar legenda</button></div><textarea data-caption rows="7" aria-label="Legenda editável"></textarea><p data-status role="status"></p>';
  document.body.append(dialog);
  const q=s=>dialog.querySelector(s),select=q('[data-format]'),canvas=q('canvas'),status=q('[data-status]'),cap=q('textarea'),fields=q('[data-fields]');
  let data=null,seq=0;const models={},backgrounds={};
  const backgroundKey=format=>'mn-boletim-fundo-v1-'+format;
  function savedBackground(format){
    if(format in backgrounds)return backgrounds[format];
    try {return backgrounds[format]=localStorage.getItem(backgroundKey(format))||'';}
    catch {return backgrounds[format]='';}
  }
  function applyBackground(model,format){
    model.style={...model.style,backgroundImage:savedBackground(format)||model.defaultBackground||''};
  }
  q('[data-background]').onclick=()=>q('[data-background-file]').click();
  q('[data-background-file]').onchange=async e=>{
    const file=e.target.files[0],format=select.value;e.target.value='';
    if(!file||!data)return;
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>12_000_000){
      status.textContent='Escolha uma imagem JPG, PNG ou WebP de até 12 MB.';return;
    }
    try {
      const bitmap=await createImageBitmap(file);
      const scale=Math.min(1,1920/Math.max(bitmap.width,bitmap.height));
      const tmp=document.createElement('canvas');
      tmp.width=Math.max(1,Math.round(bitmap.width*scale));tmp.height=Math.max(1,Math.round(bitmap.height*scale));
      const ctx=tmp.getContext('2d');ctx.fillStyle='#101820';ctx.fillRect(0,0,tmp.width,tmp.height);
      ctx.drawImage(bitmap,0,0,tmp.width,tmp.height);bitmap.close();
      const url=tmp.toDataURL('image/jpeg',0.85);backgrounds[format]=url;
      try {localStorage.setItem(backgroundKey(format),url);} catch {}
      for(const key of Object.keys(models))if(key.endsWith(':'+format))applyBackground(models[key],format);
      if(select.value===format&&data){applyBackground(data,format);await preview();}
    } catch {status.textContent='Não foi possível abrir a imagem escolhida.';}
  };
  q('[data-restore]').onclick=async()=>{
    const format=select.value;backgrounds[format]='';
    try {localStorage.removeItem(backgroundKey(format));} catch {}
    if(data){applyBackground(data,format);await preview();}
  };
  async function preview(){
    if(!data)return;const id=++seq;q('[data-download]').disabled=true;
    const tmp=document.createElement('canvas');
    try{await render(tmp,select.value,data);if(id!==seq)return;canvas.width=tmp.width;canvas.height=tmp.height;
      canvas.getContext('2d').drawImage(tmp,0,0);q('[data-download]').disabled=false;
      status.textContent=tmp.width+' × '+tmp.height+' px. '+(data.warnings||'');
    }catch{if(id===seq)status.textContent='Falha ao preparar a prévia.';}
  }
  function editFields(){
    fields.replaceChildren();
    function field(label,obj,key,multi=false){
      const l=document.createElement('label');l.textContent=label;
      const el=document.createElement(multi?'textarea':'input');el.value=obj[key]||'';
      el.oninput=()=>{obj[key]=el.value;cap.value=caption(data);void preview();};l.append(el);fields.append(l);
    }
    field('Título',data,'title');field('Período',data,'date');
    data.cards.forEach((c,i)=>{field('Cartão '+(i+1)+' · categoria',c,'label');field('Texto',c,'value',true);field('Fonte e data',c,'detail');});
    data.summaries.forEach((s,i)=>field('Resumo '+(i+1),s,'text',true));
  }
  async function choose(){
    const format=select.value,mode=q('[data-mode]').value,key=mode+':'+format,id=++seq;data=null;q('[data-download]').disabled=true;status.textContent='Carregando fontes…';
    try{const model=models[key]||await (mode==='reference'?loadReference(format):load(format));if(!('defaultBackground' in model))model.defaultBackground=model.style.backgroundImage;applyBackground(model,format);models[key]=model;if(id!==seq)return;data=model;cap.value=caption(data);editFields();await preview();}
    catch{status.textContent='Não foi possível carregar o boletim.';}
  }
  function download(blob,name){
    if(!blob)return;const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
  }
  button.onclick=()=>{dialog.showModal();void choose();};
  select.onchange=()=>void choose();q('[data-mode]').onchange=()=>void choose();q('[data-close]').onclick=()=>dialog.close();
  q('[data-download]').onclick=()=>canvas.toBlob(b=>download(b,'mundo-novo-'+select.value+'-'+day()+'.png'),'image/png');
  q('[data-copy]').onclick=async()=>{try{await navigator.clipboard.writeText(cap.value);status.textContent='Legenda copiada.';}catch{cap.select();status.textContent='Legenda selecionada para copiar.';}};
  q('[data-text]').onclick=()=>download(new Blob([cap.value],{type:'text/plain;charset=utf-8'}),'legenda-mundo-novo-'+select.value+'.txt');
})();


