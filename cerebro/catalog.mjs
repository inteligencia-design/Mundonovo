export const repository = 'https://github.com/inteligencia-design/Mundonovo';
export const revision = '40b2942d04921ae0f5cd5eeb8c6a8bfa497b2f43';

export const statusLabels = {
  operational: 'Operacional', stale: 'Atenção', failed: 'Falha',
  running: 'Em atualização', maintenance: 'Manutenção', unknown: 'Não verificado'
};

export const areas = [
  ['mercado', 'Mercados e cotações'],
  ['comercio', 'Comércio e logística'],
  ['corporativo', 'Operações corporativas'],
  ['plataforma', 'Plataforma digital']
];

// A ordem em cada entrada é origem, artefato publicado, consumidor e rotina.
export const probes = [
  { id: 'ptax', label: 'PTAX USD/BRL', source: 'bcb', file: 'usd-brl.json', module: 'quotes', workflow: 'update-usd-brl.yml', days: 4, date: 'reference_datetime', schema: 'fx' },
  { id: 'news-feed', label: 'Radar de Notícias', source: 'news-sources', file: 'market-news.json', module: 'news', workflow: 'update-market-news.yml', days: 1, date: 'updated_at_utc', schema: 'news' },
  { id: 'movers-feed', label: 'Maiores Impactos', source: 'finnhub', file: 'market-movers.json', module: 'movers', workflow: 'market-movers.yml', days: 4, date: 'updated_at', schema: 'movers' },
  { id: 'lineup-feed', label: 'Line-up Cattalini', source: 'cattalini', file: 'cattalini/current.json', module: 'shipping', workflow: 'cattalini.yml', days: 1, date: 'updated_at', schema: 'lineup' },
  { id: 'comex-feed', label: 'Comex Stat · importações', source: 'stat', file: 'mundo-comex.json', module: 'comex', workflow: 'collect-comexstat.yml', days: 75, date: 'officialUpdated', schema: 'comex' },
  { id: 'fcpo-feed', label: 'Bursa · FCPO oficial', source: 'bursa', file: 'cpo-history.json', module: 'definitive', workflow: 'update-cpo-history.yml', days: 5, date: 'latest.date', schema: 'fcpo' },
  { id: 'brent-feed', label: 'Brent · histórico', source: 'brent-source', file: 'brent-history.json', module: 'curve', workflow: 'update-brent-history.yml', days: 5, date: 'latest.date', schema: 'history' },
  { id: 'usda-feed', label: 'USDA AMS · óleo de soja', source: 'usda-ams', file: 'usda-soybean-oil.json', module: 'quotes', workflow: 'collect-usda-soybean-oil.yml', days: 16, date: 'history.last.period_end', schema: 'usda' },
  { id: 'ticker-feed', label: 'Bolsa · fechamento global', source: 'twelve', file: 'Fonte interna do portal', privateFeed: true, module: 'stocks', workflow: 'global-market-ticker.yml', days: 5, date: 'reference_date', schema: 'ticker' },
  { id: 'mpob-feed', label: 'MPOB · preços semanais', source: 'mpob', file: 'mpob-weekly-prices.json', module: 'definitive', workflow: 'mpob-weekly.yml', days: 45, date: 'fetched_at_utc', schema: 'mpob' },
  { id: 'palm-feed', label: 'USDA PSD · balanço de palma', source: 'usda-psd', file: 'palm-balance.json', module: 'supply', days: 45, date: 'reference_month', datePrecision: 'month', schema: 'palm' },
  { id: 'futures-feed', label: 'Mercado Futuro · cenários', source: 'futures-model', file: 'mercado-futuro.json', module: 'futures', workflow: 'mercado-futuro.yml', days: 3, date: 'cutoff', schema: 'futures' },
  { id: 'weather-feed', label: 'NASA POWER · climatologia', source: 'nasa-power', file: 'mercado-clima-outlook.json', module: 'futures', workflow: 'mercado-futuro.yml', days: 3, date: 'generated_at', schema: 'weather' }
];

const modules = [
  ['quotes','Cotações','mercado','portal-v7.html'], ['supply','Oferta e Demanda Global','mercado','editorial-supply.html'],
  ['news','Radar de Notícias','mercado','portal-v7.html'], ['movers','Maiores Impactos','mercado','portal-v7.html'],
  ['definitive','Cotação Definitiva','mercado','portal-v7.html'], ['stocks','Mercado Acionário','mercado','teste-bolsas.html'],
  ['futures','Mercado Futuro','mercado','mercado-futuro.html'], ['curve','Curva Mensal','mercado','curva-mensal-portal.html'],
  ['shipping','Inteligência Logística Marítima','comercio','logistica.html'], ['refineries','Inteligência de Refinarias','comercio','refinarias.html'],
  ['products','Outros Produtos','comercio','outros-produtos.html'], ['comex','Mundo Comex','comercio','mundo-comex.html'],
  ['invoice','Invoice e Line-up','comercio','invoice-lineup.html'], ['contracts','Central de Contratos','corporativo','contratos.html'],
  ['portfolio','Inteligência de Portfólio','corporativo','portfolio-intelligence.html'], ['pipeline','Pipeline Comercial','corporativo','clientes-comercial.html'],
  ['connect','Mundo Connect','corporativo','mundo-connect.html'], ['expenses','Despesas ADM','corporativo','despesas-adm.html'],
  ['calculator','Calculadora','corporativo','calculadora.html'], ['web','Mundo Novo Web','corporativo','mundo-novo-web.html'],
  ['auth','Autenticação e MFA','plataforma','index.html'], ['users','Gestão de Usuários','plataforma','gestao-usuarios-mundo-novo.html'],
  ['notices','Notificações','plataforma','mn-push-sw.js']
];

const services = [
  ['bcb','Banco Central do Brasil','scripts/update_usd_brl.py'],
  ['news-sources','Feeds dos veículos','scripts/update_market_news.py'],
  ['google-news','Google News','scripts/update_market_news.py','Referência ou descoberta de notícias. O diagnóstico acompanha o feed publicado.'],
  ['finnhub','Finnhub','scripts/market_movers.py'], ['tradingview','TradingView','scripts/market_movers.py'],
  ['cattalini','Cattalini / Unisolution','scripts/update_cattalini.py'], ['stat','Comex Stat / MDIC','scripts/collect_comexstat.py'],
  ['bursa','Bursa Malaysia Derivatives','.github/workflows/bursa-collect.yml'],
  ['brent-source','Fonte do Brent','data/brent-history.json'],
  ['mpob','Malaysian Palm Oil Board','.github/workflows/mpob-weekly.yml'], ['mpoc','Malaysian Palm Oil Council',null,'Integração ativa ainda sem evidência validada.'],
  ['usda-ams','USDA Agricultural Marketing Service','.github/workflows/collect-usda-soybean-oil.yml'],
  ['usda-psd','USDA Production, Supply and Distribution','data/palm-balance.json'],
  ['eodhd','EODHD','.github/workflows/collect-eodhd-markets.yml'],
  ['twelve','Twelve Data','docs/global-market-ticker.md','Publicação condicionada à autorização da fonte.'],
  ['nasa-power','NASA POWER','data/mercado-clima-outlook.json'],
  ['futures-model','Modelo de cenários e séries públicas','docs/mercado-futuro-metodologia.md'],
  ['docusign','DocuSign',null,'Conta, escopo e ligação ativa ainda sem validação em homologação.'],
  ['pixabay','Pixabay','portal-v7.html','Imagens e créditos do portal.'],
  ['unsplash','Unsplash','portal-v7.html','Imagens e créditos do portal.'],
  ['github','GitHub','README.md'], ['pages','GitHub Pages','README.md'], ['actions','GitHub Actions','.github/workflows'],
  ['supabase','Supabase','supabase/functions','Funções versionadas. Disponibilidade e tráfego real ainda requerem validação autorizada.'],
  ['portal-api','Backend autenticado do portal','portal-v7.html'],
  ['push','Web Push','mn-push-sw.js'], ['cnn','CNN Money','.github/workflows/cnn-money-live.yml'],
  ['oauth-market','Open Exchange Rates / fontes FX','.github/workflows/collect-open-fx.yml'],
  ['world-data','Indicadores macroeconômicos','.github/workflows/global-economic-indicators.yml'],
  ['ocr','Tesseract OCR','assets/despesas-adm/ocr'],
  ['eia','US Energy Information Administration','docs/fontes-de-dados.md','Fonte documentada para avaliação.'],
  ['gapki','GAPKI','docs/fontes-de-dados.md','Fonte documentada para avaliação.'],
  ['cme','CME Group / CBOT','docs/fontes-de-dados.md','Fonte de preços com acesso sujeito a licença.'],
  ['dalian','Dalian Commodity Exchange','docs/fontes-de-dados.md','Fonte documentada para avaliação.']
];

const verifiedLinks = [
  ['google-news','news','referência de código'], ['tradingview','stocks','gráficos'], ['tradingview','movers','gráficos'],
  ['pages','web','hospeda'], ['github','pages','publica'], ['github','actions','executa'], ['pixabay','connect','imagem'],
  ['pixabay','portfolio','imagem'], ['unsplash','pipeline','imagem'], ['push','notices','entrega'],
  ['portal-api','auth','valida sessão'], ['portal-api','users','valida acesso'], ['portal-api','connect','valida sessão'],
  ['supabase','expenses','função versionada'], ['supabase','contracts','função versionada'],
  ['supabase','invoice','esquema versionado'], ['supabase','pipeline','função versionada'],
  ['ocr','expenses','processa'], ['cnn','stocks','notícias']
];

export const geography = [
  { id:'bursa', name:'Kuala Lumpur', region:'Malásia', lat:3.146, lon:101.704, note:'Bursa Malaysia Derivatives' },
  { id:'mpob', name:'Bangi', region:'Malásia', lat:2.939, lon:101.781, note:'Malaysian Palm Oil Board' },
  { id:'usda-ams', name:'Washington, D.C.', region:'Estados Unidos', lat:38.887, lon:-77.030, note:'USDA' },
  { id:'stat', name:'Brasília', region:'Brasil', lat:-15.799, lon:-47.863, note:'Comex Stat / MDIC' },
  { id:'cattalini', name:'Paranaguá', region:'Brasil', lat:-25.509, lon:-48.521, note:'Terminal Cattalini' }
];

export const tradeCountries = {
  'Indonésia':[-2.5,118], 'Malásia':[4,109.5], 'Colômbia':[4,-73], 'Peru':[-10,-75],
  'Equador':[-1.5,-78], 'Dinamarca':[56,10], 'Singapura':[1.35,103.82], 'Estados Unidos':[38,-97]
};
export const brazil = [-14,-53];

export function summarizeTrade(data) {
  const month = data?.latestMonth;
  const product = data?.products?.palma?.months;
  if (!/^\d{4}-\d{2}$/.test(month) || !Array.isArray(product)) return null;
  const summary = product.find(row=>row?.month===month)?.origins;
  if (!Array.isArray(summary)) return null;
  const rows = summary.filter(row=>row && Object.hasOwn(tradeCountries,row.country) && Number.isFinite(row.kg) && row.kg>0);
  if (!rows.length || new Set(rows.map(row=>row.country)).size!==rows.length) return null;
  return {month, routes:rows.map(({country,kg})=>({country,kg})).sort((a,b)=>b.kg-a.kg)};
}

export const agentRoles = [
  'Diretor de Inteligência Artificial','Analista de Commodities','Analista de Mercado Futuro',
  'Analista Econômico','Analista Geopolítico','Analista de Comex','Analista de Logística',
  'Analista Comercial','Analista de Contratos','Analista de Portfólio','Analista de Infraestrutura',
  'Analista de Dados','Analista de Marketing'
].map(role => ({
  role, mode: 'Planejado', permissions: [], sources: [],
  boundary: 'Execução e acessos desativados até autorização e definição das fontes.'
}));

export const memory = [
  ['Projetos','Cérebro Mundo Novo','Inventário, diagnóstico e homologação',repository + '/tree/homologacao/cerebro-mundo-novo'],
  ['Áreas','Engenharia de confiabilidade','Monitoramento baseado em sinais e evidências','https://sre.google/workbook/monitoring/'],
  ['Áreas','Engenharia de dados','Ciclo de ingestão, processamento e publicação','https://www.oreilly.com/library/view/fundamentals-of-data/9781098108298/'],
  ['Recursos','Knowledge Graphs','Entidades, relações tipadas e proveniência','https://arxiv.org/abs/2003.02320'],
  ['Recursos','Enterprise Integration Patterns','Processamento idempotente e mensagens','https://www.enterpriseintegrationpatterns.com/patterns/messaging/IdempotentReceiver.html'],
  ['Recursos','Método PARA','Organização por projetos, áreas, recursos e arquivos','https://fortelabs.com/blog/para/'],
  ['Recursos','Visualization Analysis and Design','Desenho orientado a tarefas, exploração e seleção','https://www.cs.ubc.ca/~tmm/talks/ucsd17/ucsd17-4x4.pdf'],
  ['Arquivos','Base técnica versionada','Referência do levantamento de código',repository + '/tree/' + revision]
].map(([category,title,summary,url]) => ({ category,title,summary,url,version:1 }));

export function buildGraph(workflows) {
  const nodes = [{id:'brain',name:'Cérebro Mundo Novo',level:1}];
  const edges = [];
  for (const [id,name] of areas) {
    nodes.push({id,name,level:2,area:id});
    edges.push({from:id,to:'brain',type:'agrupamento'});
  }
  for (const [id,name,area,path,note] of modules) {
    nodes.push({id,name,area,level:3,path,note});
    edges.push({from:id,to:area,type:'agrupamento'});
  }
  for (const [id,name,path,note] of services) nodes.push({id,name,path,note,level:4});
  for (const workflow of workflows) {
    const id = 'job:' + workflow.file;
    nodes.push({id,name:workflow.name,level:6,path:'.github/workflows/' + workflow.file});
    edges.push({from:'actions',to:id,type:'orquestra'});
  }
  for (const probe of probes) {
    const {id,label,file,source,module,workflow,privateFeed} = probe;
    const job = 'job:' + workflow;
    nodes.push({id,name:label,level:5,path:privateFeed?undefined:'data/' + file,probe:id});
    nodes.push({id:'evidence:' + id,name:'Evidências · ' + label,level:7,probe:id});
    if (workflows.some(item => item.file === workflow)) {
      edges.push({from:source,to:job,type:'fornece dados'});
      edges.push({from:job,to:id,type:'publica'});
    } else edges.push({from:source,to:id,type:'fornece dados'});
    edges.push({from:id,to:module,type:'alimenta'});
    edges.push({from:id,to:'evidence:' + id,type:'gera evidência'});
  }
  for (const [from,to,type] of verifiedLinks) edges.push({from,to,type});
  return {nodes,edges};
}

export function related(id, edges, upstream = false) {
  const visited = new Set([id]);
  const queue = [id];
  for (const current of queue) {
    for (const edge of edges) {
      if (edge.type === 'agrupamento') continue;
      const start = upstream ? edge.to : edge.from;
      const next = upstream ? edge.from : edge.to;
      if (start !== current || visited.has(next)) continue;
      visited.add(next);
      queue.push(next);
    }
  }
  return queue.slice(1);
}
