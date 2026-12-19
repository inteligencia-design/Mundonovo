const portalOrigin = 'https://inteligencia-design.github.io';
const headers = {
  'Access-Control-Allow-Origin': portalOrigin,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization',
  'Cache-Control': 'private, no-store',
  Vary: 'Origin',
};

const markets = new Map([
  ['dow','Dow Jones'], ['sp500','S&P 500'], ['nasdaq','Nasdaq Composite'],
  ['ibov','Ibovespa'], ['cme','E-mini S&P 500'], ['klci','KLCI'],
  ['nifty','Nifty 50'], ['idx','IDX Composite'], ['shcomp','Shanghai Composite'],
  ['nikkei','Nikkei 225'], ['hsi','Hang Seng'], ['dax','DAX'],
]);
const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0;

function tradingDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0,10) === value;
}

export function marketSnapshot(raw, now = new Date()) {
  if (!raw) return {schema_version:1, provider:null, quotes:[]};
  const data = JSON.parse(raw);
  if (data.schema_version !== 1 || !Array.isArray(data.quotes) ||
      data.quotes.length > markets.size || !data.quotes.length) throw new Error('Invalid snapshot');
  const today = now.toISOString().slice(0,10);
  const quotes = new Map();
  for (const row of data.quotes) {
    if (!row || !markets.has(row.id) || quotes.has(row.id) ||
        typeof row.symbol !== 'string' || !row.symbol.trim() || row.symbol.length > 50 ||
        typeof row.source !== 'string' || !row.source.trim() || row.source.length > 160 ||
        !positive(row.price) || !positive(row.previous_close) ||
        !tradingDate(row.as_of) || row.as_of > today) throw new Error('Invalid quote');
    quotes.set(row.id, {
      id:row.id, name:markets.get(row.id), symbol:row.symbol,
      price:row.price, previous_close:row.previous_close, as_of:row.as_of, source:row.source,
    });
  }
  const ordered = [...markets.keys()].filter(id => quotes.has(id)).map(id => quotes.get(id));
  const dates = ordered.map(row => row.as_of).sort();
  return {
    schema_version:1, provider:'Fontes internas', data_type:'daily_close',
    updated_at:dates.at(-1), reference_date:dates[0], expected_markets:markets.size, quotes:ordered,
  };
}

export async function verifyPortalSession(portal, token, signal, send=fetch) {
  const response = await send(portal, {
    method: 'POST',
    headers: {Origin:portalOrigin, Authorization:'Bearer '+token, 'Content-Type':'application/json'},
    body: JSON.stringify({action:'validate', screen:'home'}),
    cache: 'no-store',
    redirect: 'error',
    signal,
  });
  if (response.status === 401 || response.status === 403) return false;
  if (response.status !== 204) throw new Error('Session verification unavailable');
  return true;
}

export function marketHandler({verifySession, authorizeMarket, readSnapshot}) {
  return async request => {
    const origin = request.headers.get('Origin');
    if (origin && origin !== portalOrigin) return new Response(null, {status:403, headers});
    if (request.method === 'OPTIONS') return new Response(null, {status:204, headers});
    if (request.method !== 'POST') return new Response(null, {status:405, headers});
    const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get('Authorization') ?? '')?.[1];
    if (!token) return new Response(null, {status:401, headers});
    try {
      const signal = AbortSignal.timeout(7000);
      if (!await verifySession(token, signal)) return new Response(null, {status:401, headers});
      if (!await authorizeMarket(token, signal)) return new Response(null, {status:403, headers});
      return Response.json(marketSnapshot(readSnapshot()), {headers});
    } catch {
      return new Response(null, {status:503, headers});
    }
  };
}
