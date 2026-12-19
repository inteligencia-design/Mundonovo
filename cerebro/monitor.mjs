import {summarizeTrade} from './catalog.mjs';

const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0;
const list = (value, predicate) => Array.isArray(value) && value.length > 0 && value.every(predicate);
const record = value => value && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' && value.trim().length > 0;
const schemas = {
  fx: data => data.pair === 'USD/BRL' && positive(data.value),
  news: data => list(data.news, row => record(row) && text(row.id) && text(row.title_original) && /^https?:\/\//.test(row.url))
    && new Set(data.news.map(row => row.id)).size === data.news.length,
  movers: data => ['commodity-down','commodity-up','general-down','general-up']
    .every(key => list(data[key], record)),
  lineup: data => list(data.rows, row => record(row) && text(row['ID escala']) && text(row.Navio)),
  comex: data => data.schemaVersion === 1 && /^\d{4}-\d{2}$/.test(data.latestMonth)
    && record(data.products) && Object.keys(data.products).length > 0,
  fcpo: data => data.instrument === 'FCPO' && positive(data.latest?.selected?.settlement_myr_per_tonne),
  history: data => positive(data.latest?.value),
  usda: data => list(data.history, row => record(row) && text(row.period_end) && positive(row.price)),
  ticker: data => list(data.quotes, row => record(row) && text(row.symbol) && positive(row.price ?? row.close)),
  mpob: data => list(data.months, row => record(row) && /^\d{4}-\d{2}$/.test(row.month) && list(row.records, record)),
  palm: data => record(data.years) && Object.keys(data.years).length > 0,
  futures: data => data.schema_version === 1 && list(data.assets, record),
  weather: data => text(data.source) && list(data.regions, record)
};

function field(value, path) {
  for (const key of path?.split('.') ?? []) value = key === 'last' && Array.isArray(value) ? value.at(-1) : value?.[key];
  return path ? value : null;
}

function timestamp(value, precision) {
  if (precision==='month') {
    if (typeof value!=='string' || !/^\d{4}-\d{2}$/.test(value)) return null;
    value+='-01';
  }
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(value)) return null;
  // Sem fuso explícito, a comparação é feita na granularidade do dia de referência.
  const normalized = /(?:Z|[+-]\d{2}:\d{2})$/.test(value) ? value : value.slice(0, 10);
  const day = Date.parse(value.slice(0, 10));
  if (!Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== value.slice(0, 10)) return null;
  const parsed = Date.parse(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

export function assess(probe, data, now = Date.now()) {
  if (probe.schema==='ticker' && data?.schema_version===1 && data.provider===null &&
      Array.isArray(data.quotes) && data.quotes.length===0) {
    return {status:'unknown',issue:'ticker-unpublished',quality:'A fonte interna ainda está sem cotações',freshness:'Indeterminada'};
  }
  const valid = Boolean(record(data) && schemas[probe.schema]?.(data));
  const reference = field(data, probe.date);
  const observed = timestamp(reference,probe.datePrecision);
  const referenceDay = observed !== null && !/(?:Z|[+-]\d{2}:\d{2})$/.test(reference) ? reference.slice(0,10) : null;
  const age = observed === null ? null : (now - observed) / 86400000;
  if (!valid) return {status:'failed',issue:'schema',quality:'Validação estrutural falhou',freshness:'Indeterminada',observed,referenceDay};
  if (probe.privateFeed && data.quotes.length !== data.expected_markets) {
    return {status:'unknown',issue:'ticker-incomplete',quality:data.quotes.length+' de '+data.expected_markets+' instrumentos',freshness:'Cobertura incompleta',quotes:data.quotes,observed,referenceDay};
  }
  if (age !== null && age < -1) return {status:'stale',issue:'future-date',quality:'Estrutura válida',freshness:'Data futura incompatível com o relógio',observed,referenceDay};
  if (age === null) return {status:'stale',issue:'missing-date',quality:'Estrutura válida',freshness:'Sem data de referência validável',observed};
  return {
    status:age > probe.days ? 'stale' : 'operational', issue:age > probe.days?'stale-data':undefined, quality:'Estrutura válida',
    freshness:age > probe.days ? 'Fora da janela de atualidade' : 'Dentro da janela de atualidade', observed,referenceDay,
    ...(probe.privateFeed?{quotes:data.quotes}:{})
  };
}

export function createMonitor({fetchData = fetch, onChange = () => {}, concurrency = 3} = {}) {
  const reports = new Map();
  const pending = new Map();
  const queue = [];
  const history = [];
  let active = 0;

  async function run(probe, entry) {
    const started = Date.now();
    const previous = reports.get(probe.id);
    entry.state = 'Em processamento';
    onChange();
    let report;
    let attempts = 0;
    while (attempts < 2) {
      attempts += 1;
      const sent = performance.now();
      let reachable = false;
      try {
        const response = await fetchData(probe, AbortSignal.timeout(9000));
        if (response.status === 429) {
          report = { status:'unknown', issue:'rate-limit', availability:'Limite de requisições', reason:'Aguarde a janela do fornecedor.' };
          break;
        }
        if (response.status >= 500 && attempts === 1) {
          await new Promise(resolve => setTimeout(resolve, 600));
          continue;
        }
        if (probe.privateFeed && [401,403].includes(response.status)) {
          report = {status:'unknown',issue:'ticker-private-access',availability:'Acesso restrito',reason:'Sessão ou permissão de Mercado Acionário necessária.'};
          break;
        }
        if (!response.ok) {
          report = {status:'failed',issue:'http',httpStatus:response.status,availability:'Falha HTTP',reason:'HTTP ' + response.status,latency:Math.round(performance.now() - sent)};
          break;
        }
        reachable = true;
        const payload = await response.json();
        report = {...assess(probe,payload),availability:'Artefato acessível',latency:Math.round(performance.now() - sent)};
        if (probe.schema === 'comex' && report.status !== 'failed') report.trade = summarizeTrade(payload);
        break;
      } catch (error) {
        if (reachable) {
          report = {status:'failed',issue:'invalid-json',availability:'Artefato acessível',quality:'JSON inválido ou resposta interrompida',latency:Math.round(performance.now() - sent)};
          break;
        }
        if (attempts === 1) {
          await new Promise(resolve => setTimeout(resolve, 600));
          continue;
        }
        report = {status:'unknown',issue:'connection',availability:'Sem resposta verificável',reason:error.name === 'TimeoutError' ? 'Tempo limite atingido.' : 'A conexão ou a política do navegador impediu a verificação.'};
      }
    }
    const finished = Date.now();
    const success = report.status === 'operational';
    const failed = report.status === 'failed';
    report = {...report,started,finished,attempts,
      lastSuccess:success ? finished : previous?.lastSuccess,
      counts:{
        success:(previous?.counts.success ?? 0)+Number(success),
        failed:(previous?.counts.failed ?? 0)+Number(failed),
        total:(previous?.counts.total ?? 0)+1
      }
    };
    reports.set(probe.id, report);
    entry.state = failed ? 'Falha na verificação' : report.status === 'unknown' ? 'Verificação inconclusiva' : 'Verificação concluída';
    Object.assign(entry, { started, finished, attempts, status:report.status, reason:report.reason ?? report.quality });
    pending.delete(probe.id);
    active -= 1;
    onChange();
    schedule();
    return report;
  }

  function schedule() {
    while (active < concurrency && queue.length) {
      const {probe,entry,resolve} = queue.shift();
      active += 1;
      void run(probe,entry).then(resolve);
    }
  }

  function enqueue(probe) {
    if (pending.has(probe.id)) return pending.get(probe.id).promise;
    const entry = {id:probe.id,label:probe.label,state:'Aguardando processamento',requested:Date.now()};
    const promise = new Promise(resolve => queue.push({probe,entry,resolve}));
    pending.set(probe.id, {entry,promise});
    history.unshift(entry);
    // Preserve pendências mesmo quando o limite de histórico concluído for atingido.
    if (history.length > 200) {
      const oldest = history.findLastIndex(item => item.finished);
      if (oldest >= 0) history.splice(oldest,1);
    }
    onChange();
    schedule();
    return promise;
  }

  return {enqueue,reports,history,pending,status:id => pending.has(id) ? 'running' : reports.get(id)?.status ?? 'unknown'};
}

export function reviewProbe(report,probe) {
  if (report.status==='operational') {
    return report.attempts>1?{reason:'A fonte respondeu e está em dia após a segunda tentativa.',recovered:true}:null;
  }

  let action;
  switch (report.issue) {
    case 'ticker-unpublished':
      action='Configure uma fonte autorizada para uso interno no backend do portal.';
      break;
    case 'ticker-incomplete':
      action='Confira quais instrumentos o plano da fonte cobre e complete a coleta interna.';
      break;
    case 'ticker-private-access':
      action='Entre no portal com uma conta que tenha acesso ao módulo Mercado Acionário.';
      break;
    case 'schema':
    case 'invalid-json':
      action='Confira o formato do arquivo publicado e valide a saída da coleta antes de republicar.';
      break;
    case 'future-date':
      action='Confira a data de origem e o fuso horário usado na coleta.';
      break;
    case 'missing-date':
      action=probe.date?'Confira se a coleta preenche uma data válida em '+probe.date+'.':
        'Defina uma data de referência e uma janela de atualização para esta fonte.';
      break;
    case 'stale-data':
      action=probe.workflow?'Confira a última execução da coleta e se a fonte já publicou dados mais recentes.':
        'Confira se a fonte já publicou dados mais recentes e revise o arquivo publicado.';
      break;
    case 'rate-limit':
      action='Aguarde a janela do fornecedor e execute a verificação novamente.';
      break;
    case 'connection':
      action='Confirme a disponibilidade da fonte e a conexão antes de tentar novamente.';
      break;
    case 'http':
      if (report.httpStatus===404) action='Confira o caminho e se o arquivo foi publicado.';
      else if ([401,403].includes(report.httpStatus)) action='Peça ao responsável para confirmar a permissão de leitura do arquivo.';
      else action='Confira a disponibilidade do serviço e o resultado da última publicação.';
      break;
    default:
      action='Confira a coleta e o arquivo publicado.';
  }
  return {
    reason:report.reason ?? (report.status==='failed'||report.issue==='ticker-unpublished'?report.quality:report.freshness) ?? 'Verificação inconclusiva.',
    action
  };
}
