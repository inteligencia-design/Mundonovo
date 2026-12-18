const topics = [
  { id: 'fx', label: 'PTAX USD/BRL', match: /\b(dolar|ptax|cambio|usd)\b/, file: 'usd-brl.json', days: 4 },
  { id: 'palm', label: 'FCPO · Bursa', match: /\b(fcpo|bursa|palma)\b/, file: 'cpo-history.json', days: 5 },
  { id: 'news', label: 'Radar de Notícias', match: /\b(noticias?|manchetes?|radar)\b/, file: 'market-news.json', days: 1 }
];

const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 4 });
const normalize = text => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const day = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : '';
const readable = value => day(value).split('-').reverse().join('/');

export async function answerQuestion(question, previous, read, now = Date.now(), page) {
  const query = normalize(question);
  const result = (text, topic = null, sources = []) => ({ text, topic, sources });
  if (/\b(contratos?|clientes?|faturas?|invoices?|despesas?|usuarios?|senhas?|portfolio|pipeline)\b/.test(query)) {
    return result('Este piloto consulta dados de mercado. Para informações corporativas, use o módulo correspondente do portal.');
  }
  const matches = topics.filter(item => item.match.test(query));
  const news = matches.find(item => item.id === 'news');
  const followUp = /^(e\s+)?(de quando|qual (e |foi )?a (data|fonte|referencia)|quando|qual (e |foi )?o vencimento)\b/.test(query);
  const visibleNews = page === 'news' && /\b(desta (pagina|tela)|aqui|que aconteceu)\b/.test(query);
  const topic = news ?? matches[0] ?? (followUp ? topics.find(item => item.id === previous) : null)
    ?? (visibleNews ? topics.find(item => item.id === 'news') : null);
  if (!news && matches.length > 1) return result('Você quer consultar primeiro a PTAX ou o ajuste do FCPO?');
  if (!topic) return result('Posso consultar a PTAX, o ajuste do FCPO na Bursa ou as manchetes do Radar. Qual desses você quer ver?');
  if (/\b(anteontem|historico|previsao|amanha|quanto vai|em tempo real|semana passada|ano passado)\b|\b\d{1,2}\/\d{1,2}\b|\b20\d{2}\b/.test(query)) {
    return result('Nesta versão consigo trazer a última referência disponível. Para consultar outro período, abra a fonte no portal.', topic.id);
  }
  const data = (await read(topic.file)) ?? {};
  const ref = day(topic.id === 'fx' ? data.reference_datetime : topic.id === 'palm' ? data.latest?.date : data.updated_at_utc);
  const age = now - Date.parse(ref);
  if (!ref || !Number.isFinite(age) || age < -86400000) return result('A referência da fonte está indisponível. Tente de novo mais tarde.', topic.id);
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(now);
  const yesterday = new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10);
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
