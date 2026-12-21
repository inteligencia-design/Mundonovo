const days = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', dateStyle: 'short'
});
const price = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 4 });
const change = new Intl.NumberFormat('pt-BR', { signDisplay: 'exceptZero', maximumFractionDigits: 2 });

const series = [
  { id: 'fcpo', file: 'cpo-history.json', title: 'Palma · FCPO', unit: 'RM/t', source: 'Bursa Malaysia' },
  { id: 'ptax', file: 'usd-brl-open-history.json', title: 'Dólar · PTAX venda', unit: 'R$/US$', source: 'Banco Central do Brasil' },
  { id: 'brent', file: 'brent-open-history.json', title: 'Brent · à vista', unit: 'US$/barril', source: 'EIA / FRED' }
];

function formatDay(date) {
  return days.format(new Date(date + 'T12:00:00Z'));
}

export function latestQuote(feed, data) {
  if (feed === 'fcpo') {
    const valid = (data.observations ?? []).filter(row => row.selected?.settlement_myr_per_tonne > 0 && /^\d{4}-\d{2}-\d{2}$/.test(row.date));
    const latest = valid.sort((a, b) => a.date.localeCompare(b.date)).at(-1) ?? data.latest;
    const contract = latest?.selected;
    if (!(contract?.settlement_myr_per_tonne > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(latest.date)) return null;
    const month = String(contract.contract_month ?? '');
    return {
      date: latest.date,
      value: contract.settlement_myr_per_tonne,
      percentage: contract.previous_myr_per_tonne > 0
        ? (contract.settlement_myr_per_tonne / contract.previous_myr_per_tonne - 1) * 100 : null,
      note: /^\d{6}$/.test(month) ? 'Vencimento ' + month.slice(4) + '/' + month.slice(0, 4) : ''
    };
  }
  const rows = (data.history ?? []).filter(row => Number.isFinite(row.value) && row.value > 0 && /^\d{4}-\d{2}-\d{2}$/.test(row.date));
  rows.sort((a, b) => a.date.localeCompare(b.date));
  const latest = rows.at(-1);
  if (!latest) return null;
  const previous = rows.findLast(row => row.date < latest.date);
  return {
    ...latest,
    percentage: previous ? (latest.value / previous.value - 1) * 100 : null,
    note: previous ? 'Comparado a ' + formatDay(previous.date) : ''
  };
}

function signal(quote, higher, lower) {
  if (quote?.percentage > .005) return higher;
  if (quote?.percentage < -.005) return lower;
  return '';
}

export function interpretMarket({ fcpo, ptax, brent }, today = new Date()) {
  const cutoff = new Date(today.getTime() - 7 * 86400000).toISOString().slice(0, 10);
  const fresh = quote => quote?.date >= cutoff ? quote : null;
  const parts = [
    signal(fresh(fcpo), 'A palma subiu no último ajuste disponível. Uma alta isolada ainda precisa de confirmação nos estoques e embarques.', 'A palma recuou no último ajuste disponível, um movimento compatível com o quadro de oferta folgada descrito no boletim.'),
    signal(fresh(ptax), 'A alta do dólar na PTAX tende a elevar o custo em reais de uma importação, mantendo constantes os demais custos.', 'A queda do dólar na PTAX tende a aliviar o custo em reais de uma importação, mantendo constantes os demais custos.'),
    signal(fresh(brent), 'O Brent subiu na última leitura, um possível apoio à competitividade relativa do biodiesel.', 'O Brent caiu na última leitura, um possível freio à competitividade relativa do biodiesel.')
  ].filter(Boolean);
  return parts.length ? parts.join(' ') : 'Sem variações recentes confirmadas nas séries disponíveis. A leitura estrutural permanece datada de 21/12/2026.';
}

function renderQuote(feed, quote) {
  const group = document.createElement('div');
  group.className = 'quote';
  const name = document.createElement('dt');
  const number = document.createElement('dd');
  const details = document.createElement('small');
  name.textContent = feed.title;
  number.textContent = quote ? price.format(quote.value) + ' ' + feed.unit : 'Indisponível';
  details.textContent = quote ? [
    formatDay(quote.date),
    quote.percentage === null ? null : change.format(quote.percentage) + '%',
    quote.note, feed.source
  ].filter(Boolean).join(' · ') : feed.source;
  number.append(details);
  group.append(name, number);
  return group;
}

async function refresh() {
  const results = await Promise.all(series.map(async feed => {
    try {
      const response = await fetch(new URL('../../data/' + feed.file, import.meta.url), {
        cache: 'no-cache', signal: AbortSignal.timeout(12000)
      });
      return response.ok ? latestQuote(feed.id, await response.json()) : null;
    } catch {
      return null;
    }
  }));
  document.getElementById('indicadores').replaceChildren(...series.map((feed, index) => renderQuote(feed, results[index])));
  document.getElementById('leitura').textContent = interpretMarket(Object.fromEntries(series.map((feed, index) => [feed.id, results[index]])));
  document.getElementById('atualizacao').textContent = results.some(Boolean)
    ? 'Dados consultados em ' + days.format(new Date()) + '. Quando a fonte ainda não publicou nova observação, aparece a última data disponível.'
    : 'As séries do portal estão indisponíveis no momento.';
}

if (typeof document !== 'undefined') {
  refresh();
  setInterval(() => { if (!document.hidden) refresh(); }, 900000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
}
