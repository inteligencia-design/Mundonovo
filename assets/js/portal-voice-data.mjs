const topics = [
  { id: 'fx', label: 'PTAX USD/BRL', match: /\b(dolar|ptax|cambio|usd)\b/, file: 'usd-brl.json', days: 4 },
  { id: 'palm', label: 'FCPO · Bursa', match: /\b(fcpo|bursa|palma)\b/, file: 'cpo-history.json', days: 5 },
  { id: 'news', label: 'Radar de Notícias', match: /\b(noticias?|manchetes?|radar)\b/, file: 'market-news.json', days: 1 }
];

const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 4 });
const normalize = text => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const day = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : '';
const readable = value => day(value).split('-').reverse().join('/');

const marketTopics = [
  { id:'usd-brl', label:'Dólar', unit:'reais por dólar', match:/\b(dolar|ptax|cambio)\b/ },
  { id:'fcpo', label:'Palma', unit:'ringgits por tonelada', match:/\b(palma|fcpo)\b/ },
  { id:'brent', label:'Brent', unit:'dólares por barril', match:/\bbrent\b/ },
  { id:'wti', label:'WTI', unit:'dólares por barril', match:/\bwti\b/ },
  { id:'oleo-soja', label:'Óleo de soja', unit:'centavos de dólar por libra', match:/\boleo (de )?soja\b/ },
  { id:'soja-maringa', label:'Soja de Maringá', unit:'reais por saca de 60 quilos', match:/\b(soja|maringa)\b/ }
];

async function marketAnswer(query, previous, read, today, yesterday) {
  const wantsForecast = /\b(projec(ao|oes)|previs(ao|oes)|quanto vai|vai subir|vai cair|cenario|por que|porque)\b/.test(query);
  const wantsBrief = /\b(boletim|resumo|panorama)\b/.test(query);
  const mentionsOil = /\bpetroleo\b/.test(query);
  const continuation = previous?.startsWith('market:') && /^(e\b|de quando|qual (e )?a (data|fonte))/.test(query);
  if (/\b(noticias?|manchetes?|radar)\b/.test(query)) return null;
  if (/\b(ajuste|vencimento)\b/.test(query) && /\b(palma|fcpo|bursa)\b/.test(query)) return null;
  const found = marketTopics.filter(item => item.match.test(query)
    && !(item.id === 'soja-maringa' && /\boleo (de )?soja\b/.test(query)));
  if (mentionsOil && !found.some(x=>['brent','wti'].includes(x.id))) {
    found.push(...marketTopics.filter(x=>['brent','wti'].includes(x.id)));
  }
  if (!found.length && continuation) found.push(...marketTopics.filter(x=>('market:'+x.id)===previous));
  if (!wantsBrief && !found.length) return null;
  if (!wantsBrief && !wantsForecast && !continuation && found.every(x=>['usd-brl','fcpo'].includes(x.id)) && !/\b(card|painel|mercado futuro)\b/.test(query)) return null;
  const selected = wantsBrief && !found.length ? marketTopics : found;
  const topic = selected.length === 1 ? 'market:'+selected[0].id : null;
  const result = (text, sources = []) => ({ text, topic, sources });
  if (/\b(anteontem|semana passada|ano passado)\b|\b\d{1,2}\/\d{1,2}\b/.test(query)) {
    return result('Consigo consultar a última referência disponível e as projeções publicadas no Mercado Futuro.');
  }
  const data = await read('mercado-futuro.json');
  const sources = [{ label:'Mercado Futuro', href:'portal-v7.html?page=intelligence' }];
  const explicitDays = /\b(\d{1,3})\s*(?:d|dias?)\b/.exec(query)?.[1];
  const horizon = Number(explicitDays || 90);
  if (wantsForecast && ![30,60,90,120].includes(horizon)) return result('O portal publica projeções para 30, 60, 90 e 120 dias.',sources);
  const models={trend_short:'tendência recente de preços',trend_long:'tendência de prazo mais longo',reversion:'retorno à média histórica',seasonal:'sazonalidade'};
  const lines = selected.map(meta=>{
    const asset=data?.assets?.find(a=>a.id===meta.id);
    const ref=day(asset?.last_date);
    if(!ref||!Number.isFinite(asset.last_value))return meta.label+': dado indisponível no Mercado Futuro.';
    if(asset.source_url?.startsWith('https://')) sources.push({label:asset.source,href:asset.source_url});
    const contrary=(/\bhoje\b/.test(query)&&ref!==today)||(/\bontem\b/.test(query)&&ref!==yesterday);
    const dateLabel=asset.frequency==='weekly'?'semana até ':'';
    const basis=asset.price_basis==='reference_cfd'?'Referência de CFD. ':asset.price_basis==='reference_quote'?'Cotação de referência. ':'';
    const one = meta.label+': '+number.format(asset.last_value)+' '+meta.unit+', '+dateLabel+readable(ref)+'. '+basis+(contrary?'Essa é a última data disponível. ':'');
    if(!wantsForecast)return one;
    const forecast=asset.horizons?.find(h=>h.days===horizon&&Number.isFinite(h.central));
    if(!forecast)return one+'Projeção de '+horizon+' dias indisponível.';
    const factors=Object.entries(forecast.contributions_pp||{}).filter(([key,v])=>models[key]&&Math.sign(v)===Math.sign(forecast.change_pct));
    factors.sort((a,b)=>Math.abs(b[1])-Math.abs(a[1]));
    const cause=factors.length&&Math.abs(forecast.change_pct)>=.25?' Principal fator no modelo: '+models[factors[0][0]]+'.':'';
    return one+'Projeção central em '+horizon+' dias: '+number.format(forecast.central)+' '+meta.unit+'.'+cause;
  });
  return result(lines.join('\n'),sources);
}

const spokenDate = new Intl.DateTimeFormat('pt-BR', { day:'numeric', month:'long', timeZone:'UTC' });
const spokenPercent = new Intl.NumberFormat('pt-BR', { maximumFractionDigits:2 });
const marketDate = new Intl.DateTimeFormat('sv-SE', { timeZone:'America/Sao_Paulo' });

async function narrateBulletin(weekly, read, now, today) {
  const start = new Date(Date.parse(today)-(weekly?6:0)*86400000).toISOString().slice(0,10);
  const longDate = date => spokenDate.format(new Date(date+'T12:00:00Z'));
  const [market, radar] = (await Promise.allSettled([
    read('mercado-futuro.json'), read('market-news.json')
  ])).map(r=>r.value);
  const sources = [{ label:'Mercado Futuro', href:'portal-v7.html?page=intelligence' }];
  const paragraphs = [weekly
    ? 'Aqui vai o resumo da semana, de '+longDate(start)+' a '+longDate(today)+'.'
    : 'Aqui vai o boletim de '+longDate(today)+'.'];
  const prices = [['usd-brl','O dólar de referência', 'reais por dólar'],
    ['fcpo','O óleo de palma', 'ringgits por tonelada'],
    ['brent','O petróleo Brent', 'dólares por barril']];
  for (const [id, label, unit] of prices) {
    const a=market?.assets?.find(item=>item.id===id);
    const ref=day(a?.last_date);
    if(!ref||ref>today||!Number.isFinite(a.last_value))continue;
    let text=label+' ficou em '+number.format(a.last_value)+' '+unit+'.';
    if(ref!==today)text+=' A última cotação disponível é de '+longDate(ref)+'.';
    if(a.price_basis==='reference_cfd'||a.price_basis==='reference_quote'){
      text+=' Esse valor é uma referência de mercado.';
    }else{
      const points=(a.history||[]).filter(p=>p.date<ref&&p.value>0&&(!weekly||p.date>=start));
      const base=weekly?points[0]:points.at(-1);
      if(base && ref>=start && Date.parse(ref)-Date.parse(base.date)<=7*86400000){
        const delta=100*(a.last_value/base.value-1);
        const direction=Math.abs(delta)<.005?'ficou estável':(delta>0?'subiu ':'caiu ')+spokenPercent.format(Math.abs(delta))+' por cento';
        text+=' Na comparação com '+longDate(base.date)+', '+direction+'.';
      }
    }
    paragraphs.push(text);
    if(a.source_url?.startsWith('https://'))sources.push({label:a.source,href:a.source_url});
  }
  if(paragraphs.length===1)paragraphs.push('As cotações do portal estão temporariamente indisponíveis.');
  const seen=new Set();
  const recent=(radar?.news||[]).filter(item=>{
    const t=Date.parse(item.published_at);
    if(!Number.isFinite(t)||t>now)return false;
    const ref=marketDate.format(t);
    return ref>=start&&ref<=today&&item.url?.startsWith('https://')&&(item.title_pt||item.title_original);
  }).sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at));
  for(const item of recent){
    const title=item.title_pt||item.title_original;
    const key=normalize(title);
    if(seen.has(key))continue;
    if(!seen.size)paragraphs.push('Agora, os destaques do Radar.');
    seen.add(key);
    paragraphs.push((item.source?'Segundo '+item.source+', ':'')+title.replace(/[.!?]+$/,'')+'.');
    sources.push({label:item.source||'Radar de Notícias',href:item.url});
    if(seen.size===2)break;
  }
  return {text:paragraphs.join('\n\n'),topic:null,sources};
}

export async function answerQuestion(question, previous, read, now = Date.now(), page) {
  const query = normalize(question);
  const result = (text, topic = null, sources = []) => ({ text, topic, sources });
  if (/\b(contratos?|clientes?|faturas?|invoices?|despesas?|usuarios?|senhas?|portfolio|pipeline)\b/.test(query)) {
    return result('Este piloto consulta dados de mercado. Para informações corporativas, use o módulo correspondente do portal.');
  }
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(now);
  const yesterday = new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10);
  const weekly=/\b(boletim semanal|resumo semanal|resumo da semana)\b/.test(query);
  if(weekly||/\b(boletim diario|boletim de hoje|resumo diario|resumo do dia|resumo de hoje)\b/.test(query))return narrateBulletin(weekly,read,now,today);
  const market = await marketAnswer(query, previous, read, today, yesterday);
  if (market) return market;
  const matches = topics.filter(item => item.match.test(query));
  const news = matches.find(item => item.id === 'news');
  const followUp = /^(e\s+)?(de quando|qual (e |foi )?a (data|fonte|referencia)|quando|qual (e |foi )?o vencimento)\b/.test(query);
  const visibleNews = page === 'news' && /\b(desta (pagina|tela)|aqui|que aconteceu)\b/.test(query);
  const topic = news ?? matches[0] ?? (followUp ? topics.find(item => item.id === previous) : null)
    ?? (visibleNews ? topics.find(item => item.id === 'news') : null);
  if (!news && matches.length > 1) return result('Você quer consultar primeiro a PTAX ou o ajuste do FCPO?');
  if (!topic) return result('Posso ler o resumo do Mercado Futuro, consultar uma cotação ou projeção do painel ou ler as manchetes do Radar.');
  if (/\b(anteontem|historico|previsao|amanha|quanto vai|em tempo real|semana passada|ano passado)\b|\b\d{1,2}\/\d{1,2}\b|\b20\d{2}\b/.test(query)) {
    return result('Nesta versão consigo trazer a última referência disponível. Para consultar outro período, abra a fonte no portal.', topic.id);
  }
  const data = (await read(topic.file)) ?? {};
  const ref = day(topic.id === 'fx' ? data.reference_datetime : topic.id === 'palm' ? data.latest?.date : data.updated_at_utc);
  const age = now - Date.parse(ref);
  if (!ref || !Number.isFinite(age) || age < -86400000) return result('A referência da fonte está indisponível. Tente de novo mais tarde.', topic.id);
  const freshness = (/\bhoje\b/.test(query) && ref !== today) || (/\bontem\b/.test(query) && ref !== yesterday)
    ? 'A referência disponível é de outra data. ' : age > topic.days * 86400000 ? 'A fonte está fora da janela de atualização esperada. ' : '';
  const sources = [{ label: topic.label, href: 'data/' + topic.file }];
  if (topic.id === 'fx' && Number.isFinite(data.value) && data.pair === 'USD/BRL') {
    sources.push({ label: 'Banco Central do Brasil', href: data.source_url });
    return result(freshness + `A PTAX de venda foi de ${number.format(data.value)} reais por dólar, com referência em ${readable(ref)}. É uma taxa de referência do Banco Central.`, topic.id, sources);
  }
  const selected = data.latest?.selected;
  if (topic.id === 'palm' && Number.isFinite(selected?.settlement_myr_per_tonne) && /^\d{6}$/.test(selected.contract_month)) {
    sources.push({ label: 'Bursa Malaysia Derivatives', href: data.latest.source_url });
    const contract = selected.contract_month.slice(4) + '/' + selected.contract_month.slice(0, 4);
    return result(freshness + `O ajuste oficial do FCPO foi de ${number.format(selected.settlement_myr_per_tonne)} ringgits por tonelada, em ${readable(ref)}, para o contrato com vencimento em ${contract}.`, topic.id, sources);
  }
  if (topic.id === 'news' && Array.isArray(data.news)) {
    const subject = /\bsobre\s+([a-z0-9 ]+)/.exec(query)?.[1].trim();
    const filter = /\b(palma|fcpo|bursa)\b/.test(query) ? /palma|fcpo|bursa/
      : subject ?? /\b(soja|biodiesel|logistica|cambio|petroleo)\b/.exec(query)?.[0];
    const items = data.news.filter(item => {
      const title = item?.title_pt || item?.title_original;
      if (typeof title !== 'string' || !day(item.published_at)) return false;
      if (/\bhoje\b/.test(query) && day(item.published_at) !== today) return false;
      if (/\bontem\b/.test(query) && day(item.published_at) !== yesterday) return false;
      const description = normalize([title, item.category, item.commodities, item.regions].join(' '));
      return !filter || (typeof filter === 'string' ? description.includes(filter) : filter.test(description));
    }).slice(0, 2);
    if (!items.length) return result('Não encontrei manchetes para essa consulta na edição disponível do Radar.', topic.id, sources);
    for (const item of items) sources.push({ label: item.source || 'Veículo', href: item.url });
    return result(freshness + `O Radar foi atualizado em ${readable(ref)}. Manchetes selecionadas:\n` + items.map(item => `${readable(item.published_at)} · ${item.title_pt || item.title_original}`).join('\n'), topic.id, sources);
  }
  return result('A fonte está disponível, mas o dado esperado não veio nesta atualização.', topic.id, sources);
}
