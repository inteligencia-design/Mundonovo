(() => {
  'use strict';
  const root = new URL('../../', document.currentScript.src);
  const sizes = {
    story:[1080,1920,'Stories / Reels · 9:16'],
    portrait:[1080,1440,'Feed vertical · 3:4'],
    feed:[1080,1350,'Feed retrato · 4:5'],
    square:[1080,1080,'Feed quadrado · 1:1'],
    landscape:[1080,566,'Feed horizontal · 1,91:1']
  };
  const fmt = n => Number.isFinite(n) ? n.toLocaleString('pt-BR',{maximumFractionDigits:2,minimumFractionDigits:2}) : '—';
  const date = s => /^\d{4}-\d{2}-\d{2}/.test(s||'') ? s.slice(0,10).split('-').reverse().join('/') : 'sem data';
  const brDate = () => new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date());
  async function json(path) {
    const r=await fetch(new URL(path,root),{cache:'no-cache',signal:AbortSignal.timeout(20000)});
    if(!r.ok)throw Error(path);
    return r.json();
  }
  async function load() {
    const [market,cpo,news]=await Promise.allSettled([json('data/mercado-futuro.json'),json('data/cpo-history.json'),json('data/market-news.json')]);
    const assets=market.status==='fulfilled' ? market.value.assets||[] : [];
    const palm=cpo.status==='fulfilled' ? cpo.value.latest : null;
    const dollar=assets.find(a=>a.id==='usd-brl');
    const palmValue=palm?.selected?.settlement_myr_per_tonne;
    const palmHistory=cpo.status==='fulfilled'?(cpo.value.observations||[]).slice(-35).map(x=>x.selected?.settlement_myr_per_tonne):[];
    const dollarHistory=(dollar?.history||[]).slice(-35).map(x=>x.value);
    const cards=[
      {label:'PALMA · FCPO',value:Number.isFinite(palmValue)?fmt(palmValue)+' MYR/t':'Indisponível',
       detail:palm?'Bursa Malaysia · '+date(palm.date):'Sem cotação disponível',series:palmHistory,change:palm?.selected?.previous_myr_per_tonne>0?100*(palmValue/palm.selected.previous_myr_per_tonne-1):null},
      {label:'DÓLAR · REAL',value:Number.isFinite(dollar?.last_value)?'R$ '+fmt(dollar.last_value):'Indisponível',
       detail:dollar?'BCB / PTAX · '+date(dollar.last_date):'Sem cotação disponível',series:dollarHistory,change:dollarHistory.length>1?100*(dollarHistory.at(-1)/dollarHistory.at(-2)-1):null}
    ];
    const now=Date.now(), seen=new Set(), categories=new Set();
    const items=(news.status==='fulfilled'?news.value.news||[]:[]).filter(n=>{
      const t=Date.parse(n.published_at);
      return Number.isFinite(t)&&t<=now&&t>=now-86400000&&n.url&&
        ['Óleo de palma','Soja','Petróleo','Biodiesel','Comércio exterior','Logística','Economia Brasileira','Câmbio','Mercado Financeiro Global','Conflitos Internacionais'].includes(n.category);
    }).sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at));
    const selected=[];
    for(const distinct of [true,false]){
      for(const n of items){
        if(selected.length===2)break;
        const key=(n.title_pt||n.title_original||'').trim();
        if(!key||seen.has(key)||(distinct&&categories.has(n.category)))continue;
        seen.add(key);categories.add(n.category);selected.push(n);
      }
    }
    for(let i=0;i<2;i++){
      const n=selected[i];
      cards.push(n?{label:'NOTÍCIA · '+n.category.toUpperCase(),value:n.title_pt||n.title_original,
        detail:(n.source||'Fonte')+' · '+date(n.published_at),url:n.url,category:n.category,image:n.image?.relevance_score>=30?n.image.url:null,credit:n.image?.author}:
        {label:'ACONTECIMENTO',value:'Sem notícia recente disponível',detail:'Últimas 24 horas'});
    }
    return {date:brDate(),cards};
  }
  const emojis={'Óleo de palma':'🌴','Soja':'🌱','Petróleo':'🛢️','Biodiesel':'♻️','Comércio exterior':'🚢','Logística':'🚚','Economia Brasileira':'📊','Câmbio':'💵','Mercado Financeiro Global':'📈','Conflitos Internacionais':'🌍'};
  function caption(data){
    const c=data.cards;
    return ['🌐 Mundo Novo | Resumo do mercado · '+data.date,'',
      '🌴 Palma FCPO: '+c[0].value+' ('+c[0].detail+')',
      '💵 Dólar: '+c[1].value+' ('+c[1].detail+')','',
      (emojis[c[2].category]||'📰')+' '+c[2].value+' — '+c[2].detail,
      (emojis[c[3].category]||'📌')+' '+c[3].value+' — '+c[3].detail,'',
      'Acompanhe os movimentos do mercado com a Mundo Novo. ✨',
      '#MundoNovo #Mercado #Commodities #Palma #Câmbio'].join('\n');
  }
  const imageCache=new Map();
  function image(path){
    if(!imageCache.has(path))imageCache.set(path,new Promise((resolve,reject)=>{
      const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error(path));img.src=new URL(path,root).href;
    }));
    return imageCache.get(path);
  }
  function rounded(ctx,x,y,w,h,r,fill,stroke){
    ctx.beginPath();ctx.roundRect(x,y,w,h,r);
    if(fill){ctx.fillStyle=fill;ctx.fill();}
    if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=2;ctx.stroke();}
  }
  function cover(ctx,img,w,h){
    const scale=Math.max(w/img.width,h/img.height),dw=img.width*scale,dh=img.height*scale;
    ctx.drawImage(img,(w-dw)/2,(h-dh)/2,dw,dh);
  }
  function wrap(ctx,text,x,y,maxW,lineH,maxLines){
    const words=String(text).split(/\s+/),lines=[];let line='';
    for(const word of words){
      const next=line?line+' '+word:word;
      if(line&&ctx.measureText(next).width>maxW){lines.push(line);line=word;}else line=next;
    }
    if(line)lines.push(line);
    if(lines.length>maxLines){
      lines.length=maxLines;let last=lines[maxLines-1];
      while(last&&ctx.measureText(last+'…').width>maxW)last=last.slice(0,-1);
      lines[maxLines-1]=last+'…';
    }
    lines.forEach((l,i)=>ctx.fillText(l,x,y+i*lineH,maxW));
    return lines.length;
  }
  async function render(canvas,format,data,layer='all'){
    const [w,h]=sizes[format]||sizes.story;canvas.width=w;canvas.height=h;
    const ctx=canvas.getContext('2d'),H=h,W=w;
    if(layer!=='overlay'){
      ctx.fillStyle='#091318';ctx.fillRect(0,0,W,H);
      try{cover(ctx,await image('assets/card11-earth.webp'),W,H);}catch{}
      const g=ctx.createLinearGradient(0,0,W,H);g.addColorStop(0,'rgba(5,15,20,.70)');g.addColorStop(1,'rgba(5,12,17,.94)');
      ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
    }
    if(layer==='background')return;
    const story=format==='story',short=H<800;
    const margin=short?32:58,logoH=short?55:story?132:90,logoW=logoH*1.41;
    const top=story?140:short?20:44;
    rounded(ctx,(W-logoW)/2,top,logoW,logoH,12,'#f5f5f2');
    try{const logo=await image('assets/mundonovo-trade-logo-oficial.svg');
      ctx.drawImage(logo,(W-logoW*.84)/2,top+logoH*.08,logoW*.84,logoH*.84);
    }catch{}
    const titleY=top+logoH+(short?35:story?80:55);
    ctx.textAlign='center';ctx.fillStyle='#f7f2e6';ctx.font='bold '+(short?32:story?58:46)+'px Arial, sans-serif';
    ctx.fillText('Resumo do mercado',W/2,titleY);
    ctx.font=(short?17:25)+'px Arial, sans-serif';ctx.fillStyle='#e6c783';
    ctx.fillText(data.date,W/2,titleY+(short?23:38));ctx.textAlign='left';
    const y0=titleY+(short?38:story?90:62),bottom=H-(story?190:short?35:70);
    const gap=short?12:24,cw=(W-2*margin-gap)/2,ch=(bottom-y0-gap)/2;
    const photos=story?await Promise.all(data.cards.map(async c=>{
      if(typeof c.image!=='string'||!/^\.\/data\/news-images\/[a-f0-9]+\.jpg$/i.test(c.image))return null;
      try{return await image(c.image);}catch{return null;}
    })):[];
    data.cards.forEach((card,i)=>{
      const x=margin+(i%2)*(cw+gap),y=y0+Math.floor(i/2)*(ch+gap);
      rounded(ctx,x,y,cw,ch,short?12:22,'rgba(15,28,34,.94)','#8a713d');
      const pad=short?14:26,ix=x+pad,iw=cw-2*pad;
      ctx.fillStyle=i<2?'#e7c682':'#efb4ce';
      const labelSize=short?15:story?22:19;
      ctx.font='bold '+labelSize+'px Arial, sans-serif';
      wrap(ctx,card.label,ix,y+pad+labelSize,iw,labelSize+2,1);
      ctx.fillStyle='#f8f4ea';
      const valSize=i<2?(short?32:story?46:38):(short?19:story?36:25);
      ctx.font='bold '+valSize+'px Arial, sans-serif';
      const sourceY=y+ch-pad;
      const valueY=y+pad+labelSize+(short?29:story?62:47);
      const lineH=valSize*1.2;
      const maxLines=Math.max(1,Math.floor((sourceY-(short?22:34)-valueY)/lineH)+1);
      const lineCount=wrap(ctx,card.value,ix,valueY,iw,lineH,Math.min(i<2?3:5,maxLines));
      if(story&&i<2&&Array.isArray(card.series)){
        if(Number.isFinite(card.change)){
          ctx.fillStyle=card.change>=0?'#79cbb1':'#ef9c86';ctx.font='bold 25px Arial, sans-serif';
          ctx.fillText((card.change>=0?'+':'')+fmt(card.change)+'% · sessão',ix,valueY+45,iw);
        }
        const vals=card.series.filter(Number.isFinite),topY=valueY+85,botY=sourceY-42;
        if(vals.length>2&&botY>topY){
          const lo=Math.min(...vals),hi=Math.max(...vals),span=Math.max(hi-lo,1e-8);
          ctx.strokeStyle='#e4c37c';ctx.lineWidth=3;ctx.lineJoin='round';ctx.beginPath();
          vals.forEach((v,j)=>{const px=ix+j/(vals.length-1)*iw,py=botY-(v-lo)/span*(botY-topY);if(j===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);});ctx.stroke();
        }
      }
      if(story&&i>=2&&photos[i]){
        const photoY=valueY+(lineCount-1)*lineH+22,photoH=Math.min(220,sourceY-35-photoY);
        if(photoH>=80){
          const img=photos[i],scale=Math.max(iw/img.width,photoH/img.height);
          ctx.save();rounded(ctx,ix,photoY,iw,photoH,12,null,null);ctx.clip();
          ctx.drawImage(img,ix+(iw-img.width*scale)/2,photoY+(photoH-img.height*scale)/2,img.width*scale,img.height*scale);ctx.restore();
          ctx.fillStyle='#b1c0c4';ctx.font='14px Arial, sans-serif';
          wrap(ctx,'Imagem ilustrativa · Pixabay'+(card.credit?' · '+card.credit:''),ix,photoY+photoH+17,iw,16,1);
        }
      }
      ctx.fillStyle='#b1c0c4';ctx.font=(short?13:story?19:16)+'px Arial, sans-serif';
      wrap(ctx,card.detail,ix,sourceY,iw,20,1);
    });
    ctx.textAlign='center';ctx.fillStyle='#dfc387';ctx.font=(short?14:22)+'px Arial, sans-serif';
    ctx.fillText('MUNDO NOVO  ·  INTELIGÊNCIA DE MERCADO',W/2,Math.min(H-12,bottom+(story?60:short?22:36)));
    ctx.textAlign='left';
  }
  window.MundoNovoResumo={sizes,load,render,caption};
  const button=document.getElementById('export-summary');
  if(!button)return;
  const dialog=document.createElement('dialog');dialog.className='summary-dialog';
  dialog.innerHTML='<div class="summary-head"><h2>Exportar resumo</h2><button type="button" data-close>Fechar</button></div><label>Formato Instagram <select data-format></select></label><canvas data-preview></canvas><div class="summary-actions"><button type="button" data-download>Baixar PNG</button><button type="button" data-copy>Copiar legenda</button><button type="button" data-text>Baixar legenda</button></div><textarea data-caption rows="9" aria-label="Legenda editável"></textarea><p data-status role="status"></p>';
  document.body.append(dialog);
  const select=dialog.querySelector('[data-format]'),canvas=dialog.querySelector('canvas'),status=dialog.querySelector('[data-status]'),cap=dialog.querySelector('textarea');
  Object.entries(sizes).forEach(([key,[w,h,label]])=>{const opt=document.createElement('option');opt.value=key;opt.textContent=label+' · '+w+' × '+h;select.append(opt);});
  let data=null,sequence=0;
  async function preview(){
    const id=++sequence;dialog.querySelector('[data-download]').disabled=true;status.textContent='Preparando prévia…';
    const tmp=document.createElement('canvas');
    try{await render(tmp,select.value,data);if(id!==sequence)return;
      canvas.width=tmp.width;canvas.height=tmp.height;canvas.getContext('2d').drawImage(tmp,0,0);
      dialog.querySelector('[data-download]').disabled=false;status.textContent=tmp.width+' × '+tmp.height+' px';
    }catch{status.textContent='Não foi possível preparar a prévia.';}
  }
  function download(blob,name){
    const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  button.addEventListener('click',async()=>{
    dialog.showModal();status.textContent='Carregando dados…';
    try{data=await load();cap.value=caption(data);await preview();}catch{status.textContent='Dados indisponíveis.';}
  });
  dialog.querySelector('[data-close]').onclick=()=>dialog.close();
  select.onchange=()=>{if(data)preview();};
  dialog.querySelector('[data-download]').onclick=()=>{if(!data)return;canvas.toBlob(b=>{if(b)download(b,'mundo-novo-'+select.value+'.png');},'image/png');};
  dialog.querySelector('[data-copy]').onclick=async()=>{try{await navigator.clipboard.writeText(cap.value);status.textContent='Legenda copiada.';}catch{cap.select();status.textContent='Selecione e copie a legenda.';}};
  dialog.querySelector('[data-text]').onclick=()=>download(new Blob([cap.value],{type:'text/plain;charset=utf-8'}),'legenda-mundo-novo.txt');
})();
