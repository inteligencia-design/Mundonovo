// Alerts run only after portal-v7 accepts the session and loads a screen.
const minute = 60_000;
const clock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});
const closed = new Set((
  '2026-11-02 2026-11-20 2026-12-24 2026-12-25 2026-12-31 ' +
  '2027-01-01 2027-02-08 2027-02-09 2027-03-26 2027-04-21 2027-05-27 ' +
  '2027-09-07 2027-10-12 2027-11-02 2027-11-15 2027-12-24 2027-12-31'
).split(' '));

// Dispatch at :01 each hour from 09:01 through 18:01, São Paulo time.
function dollarSlot(now) {
  const [date, time] = clock.format(now).split(' ');
  const weekday = new Date(date + 'T12:00:00Z').getUTCDay();
  if (!weekday || weekday === 6 || closed.has(date)) return null;
  const [hour, minutes] = time.split(':').map(Number);
  if (hour < 9 || hour > 18 || minutes !== 1) return null;
  return date + '/' + hour;
}

export function startAlerts() {
  if (document.getElementById('mn-alert-slot')) return;
  const box = document.createElement('aside');
  box.id = 'mn-alert-slot';
  box.hidden = true;
  box.setAttribute('aria-live', 'polite');
  box.style.cssText = 'position:fixed;top:0;right:0;z-index:2147483000;width:min(273px,calc(100vw - 8px));height:101px;max-height:100dvh;overflow:visible;box-sizing:border-box;isolation:isolate';
  const alertStyle = document.createElement('style');
  alertStyle.textContent = '#mn-alert-slot:hover > *, #mn-alert-slot > a:focus-visible {border-color:#f4d575!important;box-shadow:inset 0 0 18px rgba(212,175,55,.45), 0 5px 18px rgba(212,175,55,.45);}' ;
  document.head.append(alertStyle);
  document.body.append(box);
  const queue = [];
  const cardStyle = 'position:absolute;inset:0;width:100%;height:100%;min-width:0;box-sizing:border-box;background:#080808;color:white;border:2px solid #D4AF37;border-radius:14px;padding:0;margin:0;overflow:hidden;transition:box-shadow .22s ease,border-color .22s ease;';
  let active = false;
  function showNext() {
    if (active || !queue.length || document.hidden) return;
    const {card, duration} = queue.shift();
    active = true;
    box.replaceChildren(card);
    box.hidden = false;
    setTimeout(() => {
      box.replaceChildren();
      box.hidden = true;
      active = false;
      showNext();
    }, duration);
  }
  function enqueue(card, duration, priority = false) {
    const entry = {card, duration};
    if (priority) queue.unshift(entry);
    else queue.push(entry);
    showNext();
  }
  function announce(item, preview = false) {
    const title = (item.title_pt || item.title_original || '').trim();
    if (!title) return;
    const card = document.createElement('a');
    card.dataset.mnNewsAlert = 'true';
    card.style.cssText = cardStyle + 'display:grid;grid-template-rows:24px minmax(0,1fr) 17px;align-items:stretch;padding:0;font-family:system-ui,sans-serif;text-decoration:none;transition:box-shadow 250ms ease,border-color 250ms ease;cursor:pointer;';
    card.href = '?page=news&noticia=' + encodeURIComponent(item.id);
    card.title = title;
    card.setAttribute('aria-label', 'Plantão de Mercado: ' + title + '. Acessar notícia');
    const header = document.createElement('span');
    header.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:6px;padding:0 9px;background:linear-gradient(100deg,#A38227,#E7C65C);color:#080808;font:800 10px/1 system-ui,sans-serif;letter-spacing:1.4px;white-space:nowrap;overflow:hidden;';
    const heading = document.createElement('span');
    heading.textContent = 'PLANTÃO DE MERCADO';
    heading.style.cssText = 'overflow:hidden;text-overflow:ellipsis;';
    const dot = document.createElement('span');
    dot.setAttribute('aria-hidden','true');
    dot.style.cssText = 'width:5px;height:5px;border-radius:50%;background:#080808;flex:none;';
    header.append(heading,dot);
    const body = document.createElement('span');
    body.style.cssText = 'display:flex;align-items:center;min-height:0;overflow:hidden;padding:1px 9px;';
    const headline = document.createElement('span');
    headline.textContent = title;
    headline.style.cssText = 'display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere;color:#fff;font:700 12.5px/1.23 system-ui,sans-serif;';
    body.append(headline);
    const footer = document.createElement('span');
    footer.textContent = 'Acessar notícia →';
    footer.style.cssText = 'display:flex;align-items:center;justify-content:flex-end;padding:0 9px 2px;color:#D4AF37;font:500 10px/1 system-ui,sans-serif;';
    card.append(header,body,footer);
    window.dispatchEvent(new CustomEvent(preview ? 'mundonovo:previa-noticia' : 'mundonovo:noticia-alta', {detail:{id:item.id,title,category:item.category,publishedAt:item.published_at,source:item.source,url:item.url}}));
    enqueue(card, Math.min(18000, Math.max(10000, title.split(/\s+/).length * 550 + 3000)));
  }
  let previewNews = new URLSearchParams(location.search).get('testeNoticia') === '1';
  let newsBusy = false;
  async function news() {
    if (newsBusy || document.hidden) return;
    newsBusy = true;
    try {
      const response = await fetch('./data/market-news.json', {cache:'no-cache', signal:AbortSignal.timeout(15000)});
      if (!response.ok) return;
      const {news: items} = await response.json();
      if (!Array.isArray(items) || !items.length) return;
      const high = items.filter(n => n.id && n.impact === 'Alto');
      if (previewNews && high.length) { previewNews = false; announce(high[0], true); }
      const key = 'mn.alerts.news.v1';
      const previous = sessionStorage.getItem(key);
      const known = new Set(JSON.parse(previous || '[]'));
      for (const n of high.slice().reverse()) {
        if (known.has(n.id)) continue;
        known.add(n.id);
        if (previous) announce(n);
      }
      sessionStorage.setItem(key, JSON.stringify([...known].slice(-4000)));
    } catch { /* Retry on next poll. */ } finally { newsBusy = false; }
  }

  function dollarWidget(slot) {
    const card = document.createElement('div');
    card.dataset.mnDollarWidget = 'true';
    card.style.cssText = cardStyle;
    const container = document.createElement('div');
    container.className = 'tradingview-widget-container';
    container.style.cssText = 'width:100%;height:auto';
    const widget = document.createElement('div');
    widget.className = 'tradingview-widget-container__widget';
    widget.style.cssText = 'width:100%;height:auto';
    container.append(widget);
    const credit = document.createElement('div');
    credit.style.cssText = 'text-align:center;font:11px/14px Arial,sans-serif;padding-top:1px';
    const link = document.createElement('a');
    link.href = 'https://www.tradingview.com/symbols/FX_IDC-USDBRL/';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.style.cssText = 'color:#8db8ff;padding:0;border:0;background:transparent;font:inherit';
    link.textContent = 'USD/BRL · TradingView';
    credit.append(link);
    container.append(credit);
    const script = document.createElement('script');
    script.src = 'https://s3.tradingview.com/external-embedding/embed-widget-single-quote.js';
    script.async = true;
    script.textContent = JSON.stringify({
      symbol:'FX_IDC:USDBRL', width:'100%', colorTheme:'dark', locale:'br', isTransparent:false
    });
    container.append(script);
    card.append(container);
    enqueue(card, 30000, true);
    window.dispatchEvent(new CustomEvent('mundonovo:dolar', {
      detail:{pair:'FX_IDC:USDBRL',scheduledSlot:slot,source:'TradingView Single Ticker'}
    }));

  }

  function quote() {
    const slot = dollarSlot(new Date());
    if (!slot || document.hidden || sessionStorage.getItem('mn.alerts.usd.slot') === slot) return;
    sessionStorage.setItem('mn.alerts.usd.slot', slot);
    dollarWidget(slot);
  }
  const testDollarWidget = new URLSearchParams(location.search).get('testeDolar') === '1';
  if (testDollarWidget && !document.hidden) {
    const currentSlot = dollarSlot(new Date());
    if (currentSlot) sessionStorage.setItem('mn.alerts.usd.slot', currentSlot);
    dollarWidget('teste-manual');
  }

  news(); quote();
  setInterval(news, minute);
  setInterval(quote, 10000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { showNext(); news(); quote(); } });
}
