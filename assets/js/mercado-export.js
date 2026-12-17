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
  async function load(format='story') {
    const end=day(),start=shift(end,format==='square'?-6:0);
    const [market,cpo,news,style]=await Promise.allSettled([
      json('data/mercado-futuro.json'),json('data/cpo-history.json'),json('data/market-news.json'),json('assets/boletins/'+format+'.json')
    ]);
    const get = x => x.status==='fulfilled' ? x.value : {};
    const assets=get(market).assets||[],palm=get(cpo).latest,styles=get(style);
    const range=format==='square'?br(start)+' a '+br(end):br(end);
    function price(label,history,unit,source,detail,digits=2) {
      const valid=(history||[]).filter(x=>Number.isFinite(x.value)&&/^\d{4}-\d\d-\d\d$/.test(x.date)&&x.date<=end).sort((a,b)=>a.date.localeCompare(b.date));
      const period=valid.filter(x=>x.date>=start),last=valid.at(-1);
      if(!last)return {label,value:'Indisponível',detail,source};
      const first=format==='square'?period[0]:valid.at(-2);
      const change=first && first.date!==last.date && first.value>0 ? (last.value/first.value-1)*100 : null;
      return {label,value:num(last.value,digits)+' '+unit,detail:detail+' · '+br(last.date),source,
        series:(format==='square'?period:valid.slice(-2)).map(x=>x.value),change,quoteDate:last.date};
    }
    const palmHistory=(get(cpo).observations||[]).map(x=>({date:x.date,value:x.selected?.settlement_myr_per_tonne}));
    if(palm?.date&&!palmHistory.some(x=>x.date===palm.date))palmHistory.push({date:palm.date,value:palm.selected?.settlement_myr_per_tonne});
    const usd=assets.find(x=>x.id==='usd-brl'),brent=assets.find(x=>x.id==='brent');
    const cards=[
      price('PALMA · FCPO',palmHistory,'MYR/t',palm?.source_url,'Bursa Malaysia',0),
      price('DÓLAR · USD/BRL',usd?.history,'BRL',usd?.source_url,'BCB · PTAX',4)
    ];
    const items=(get(news).news||[]).filter(n=>{
      const t=Date.parse(n.published_at);
      if(!Number.isFinite(t)||t>Date.now()||!n.url)return false;
      const local=day(new Date(t));return local>=start&&local<=end;
    }).sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at));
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
      price('PETRÓLEO · BRENT',brent?.history,'USD/barril',brent?.source_url,'Brent',2),story(selected[2],selected[2]?(selected[2].category||'POLÍTICA / ECONOMIA').toUpperCase():'POLÍTICA / ECONOMIA'));
    const summaries=[];
    for(const n of [...selected.filter(Boolean),...items.filter(x=>!used.has(x.id||x.url))]) {
      const title=n.title_pt||n.title_original;if(!title||summaries.some(s=>s.title===title))continue;
      summaries.push({title,text:(n.category||'Mercado')+' · '+title,source:n.url,author:n.source});if(summaries.length===4)break;
    }
    while(summaries.length<4)summaries.push({text:'',source:''});
    cards.forEach(c=>{
      const ref=(styles.referenceImages||[]).find(r=>r.source&&r.source===c.source);
      if(ref){c.image=ref.image;c.credit=ref.credit;c.imageSource=ref.imageSource;c.license=ref.license;}
    });
    return {format,title:styles.title||(format==='square'?'Boletim Semanal':'Boletim Diário'),date:range,cards,summaries,style:styles,
      warnings:[market,cpo,news,style].some(x=>x.status==='rejected')?'Algumas fontes estão indisponíveis. Confira os campos antes de baixar.':''};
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
    const [W,H]=sizes[format]||sizes.story;canvas.width=W;canvas.height=H;
    const ctx=canvas.getContext('2d'),s=data.style||{},story=format==='story';
    const accent=s.accent||'#e4c58d',fg=s.textColor||'#fff',muted=s.mutedColor||'#c9d4d8';
    const bg=await image(s.backgroundImage),logo=await image('assets/mundonovo-trade-logo-oficial.svg');
    if(layer!=='overlay'){
      ctx.fillStyle=s.bgColor||'#0a1820';ctx.fillRect(0,0,W,H);
      if(bg){ctx.save();ctx.filter='brightness('+Math.min(160,s.brightness||100)+'%)';cover(ctx,bg,0,0,W,H);ctx.restore();}
      ctx.fillStyle='rgba(0,0,0,'+Math.max(.18,(s.shade||0)/100)+')';ctx.fillRect(0,0,W,H);
    }
    if(layer==='background')return;
    const margin=story?58:42,top=story?130:24;
    let y=top;
    if(s.showLogo!==false&&logo){
      const lw=story?215:130,lh=lw/1.41;
      if(s.plaque!==false)box(ctx,(W-lw)/2-8,y-5,lw+16,lh+10,10,'#f5f5f2');
      ctx.drawImage(logo,(W-lw)/2,y,lw,lh);y+=lh+(story?54:22);
    }
    ctx.textAlign='center';ctx.fillStyle=fg;ctx.font='bold '+(story?58:42)+'px Arial';
    ctx.fillText(data.title,W/2,y+(story?56:40),W-2*margin);y+=story?98:65;
    ctx.fillStyle=accent;ctx.font=(story?26:20)+'px Arial';ctx.fillText(data.date,W/2,y,W-2*margin);ctx.textAlign='left';
    y+=story?45:23;
    const summaryH=story?340:225,gap=story?20:12,footer=story?90:35;
    const bottom=H-footer-summaryH-gap, cw=(W-2*margin-gap)/2,ch=(bottom-y-2*gap)/3;
    const pics=await Promise.all(data.cards.map(c=>c.image?image(c.image):null));
    data.cards.slice(0,6).forEach((c,i)=>{
      const x=margin+(i%2)*(cw+gap),cy=y+Math.floor(i/2)*(ch+gap),pad=story?24:14;
      box(ctx,x,cy,cw,ch,s.radius||12,s.cardColor||'#101e25',accent);
      const ix=x+pad,iw=cw-2*pad;
      ctx.fillStyle=accent;ctx.font='bold '+(story?24:17)+'px Arial';wrap(ctx,c.label,ix,cy+pad+(story?24:17),iw,26,1);
      const vy=cy+pad+(story?77:48),vsize=story?(i===0||i===1||i===4?42:32):(i===0||i===1||i===4?27:21);
      ctx.fillStyle=fg;ctx.font='bold '+vsize+'px Arial';
      const thumb=!story&&pics[i]&&i>=2&&i!==4;
      const textW=thumb?iw-90:iw;
      const lines=wrap(ctx,c.value,ix,vy,textW,vsize*1.18,story?4:3);
      if(thumb){cover(ctx,pics[i],ix+iw-78,vy-12,78,58);}
      const sy=cy+ch-pad;
      if(s.showChange!==false&&Number.isFinite(c.change)){ctx.fillStyle=c.change>=0?'#79cbb1':'#ef9c86';ctx.font='bold '+(story?22:15)+'px Arial';ctx.fillText((c.change>=0?'+':'')+num(c.change,2)+'% · '+(format==='square'?'período':'sessão'),ix,vy+lines*vsize*1.18+12,iw);}
      if(s.showCharts!==false&&c.series?.length>1&&ch>(story?280:160)){
        const vals=c.series.filter(Number.isFinite),gy=vy+Math.max(1,lines)*vsize*1.18+(s.showChange!==false&&Number.isFinite(c.change)?42:12),gb=sy-(story?40:22);
        if(gb>gy+12&&vals.length>1){
          const lo=Math.min(...vals),span=Math.max(...vals)-lo||1;
          ctx.strokeStyle=accent;ctx.lineWidth=3;ctx.beginPath();
          vals.forEach((v,j)=>{const px=ix+j/(vals.length-1)*iw,py=gb-(v-lo)/span*(gb-gy);j?ctx.lineTo(px,py):ctx.moveTo(px,py);});ctx.stroke();
        }
      } else if(pics[i]&&story){
        const py=vy+Math.max(1,lines)*vsize*1.18+10,ph=Math.min(150,sy-35-py);
        if(ph>35){cover(ctx,pics[i],ix,py,iw,ph);ctx.fillStyle=muted;ctx.font='13px Arial';wrap(ctx,c.credit||'Imagem da fonte',ix,py+ph+15,iw,15,1);}
      }
      ctx.fillStyle=muted;ctx.font=(story?18:13)+'px Arial';wrap(ctx,c.detail,ix,sy,iw,18,1);
    });
    const sy=bottom+gap;
    box(ctx,margin,sy,W-2*margin,summaryH,s.radius||12,s.cardColor||'#101e25',accent);
    const line=story?72:49;
    data.summaries.slice(0,4).forEach((item,i)=>{
      ctx.fillStyle=fg;ctx.font=(story?24:17)+'px Arial';
      wrap(ctx,item.text,margin+22,sy+(story?37:29)+i*line,W-2*margin-44,story?28:20,2);
    });
    ctx.textAlign='center';ctx.fillStyle=accent;ctx.font=(story?20:14)+'px Arial';
    ctx.fillText('MUNDO NOVO · INTELIGÊNCIA DE MERCADO',W/2,H-(story?34:12));ctx.textAlign='left';
  }
  function caption(data) {
    const lines=['🌐 Mundo Novo | '+data.title+' · '+data.date,''];
    data.cards.forEach(c=>{if(c.value&&c.value!=='Indisponível')lines.push(c.label+' · '+c.value+' ('+c.detail+')');});
    lines.push('',...data.summaries.filter(s=>s.text).map(s=>'• '+s.text),'');
    const credits=data.cards.filter(c=>c.credit||c.imageSource).map(c=>[c.credit,c.imageSource,c.license].filter(Boolean).join(' · '));
    if(credits.length)lines.push('Créditos de imagem',...credits,'');
    lines.push('#MundoNovo #Mercado #Commodities');return lines.join('\n');
  }
  window.MundoNovoResumo={sizes,load,render,caption};
  const button=document.getElementById('export-summary');if(!button)return;
  const dialog=document.createElement('dialog');dialog.className='summary-dialog';
  dialog.innerHTML='<div class="summary-head"><h2>Boletins de mercado</h2><button type="button" data-close>Fechar</button></div><label>Modelo <select data-format><option value="story">Diário · 1080 × 1920</option><option value="square">Semanal · 1080 × 1080</option></select></label><div class="summary-actions"><button type="button" data-background>Trocar fundo</button><button type="button" data-restore>Restaurar fundo</button><input type="file" data-background-file accept="image/jpeg,image/png,image/webp" hidden></div><small>Somente o fundo será alterado.</small><canvas data-preview style="display:block;max-width:100%;max-height:48vh;width:auto;height:auto;margin:auto"></canvas><details><summary>Editar título, cartões e resumos</summary><div data-fields></div></details><div class="summary-actions"><button type="button" data-download>Baixar PNG</button><button type="button" data-copy>Copiar legenda</button><button type="button" data-text>Baixar legenda</button></div><textarea data-caption rows="7" aria-label="Legenda editável"></textarea><p data-status role="status"></p>';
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
      if(models[format])applyBackground(models[format],format);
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
    const format=select.value,id=++seq;data=null;q('[data-download]').disabled=true;status.textContent='Carregando fontes…';
    try{const model=models[format]||await load(format);if(!('defaultBackground' in model))model.defaultBackground=model.style.backgroundImage;applyBackground(model,format);models[format]=model;if(id!==seq)return;data=model;cap.value=caption(data);editFields();await preview();}
    catch{status.textContent='Não foi possível carregar o boletim.';}
  }
  function download(blob,name){
    if(!blob)return;const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
  }
  button.onclick=()=>{dialog.showModal();void choose();};
  select.onchange=()=>void choose();q('[data-close]').onclick=()=>dialog.close();
  q('[data-download]').onclick=()=>canvas.toBlob(b=>download(b,'mundo-novo-'+select.value+'-'+day()+'.png'),'image/png');
  q('[data-copy]').onclick=async()=>{try{await navigator.clipboard.writeText(cap.value);status.textContent='Legenda copiada.';}catch{cap.select();status.textContent='Legenda selecionada para copiar.';}};
  q('[data-text]').onclick=()=>download(new Blob([cap.value],{type:'text/plain;charset=utf-8'}),'legenda-mundo-novo-'+select.value+'.txt');
})();
