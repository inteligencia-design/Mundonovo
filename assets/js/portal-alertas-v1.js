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
  const box = document.createElement('aside');
  box.setAttribute('aria-live', 'polite');
  box.style.cssText = 'position:fixed;top:0;right:0;z-index:2147483000;width:min(273px,70vw);max-height:100dvh;overflow:auto;display:grid;align-content:start';
  document.body.append(box);
  function announce(type, detail, message) {
    window.dispatchEvent(new CustomEvent('mundonovo:' + type, {detail}));
    const card = document.createElement('div');
    card.style.cssText = 'background:#111;color:#fff;border:1px solid #d4af37;border-radius:6px;padding:10px;margin:0;font:14px system-ui;zoom:.9;overflow-wrap:anywhere';
    card.textContent = message;
    box.append(card);
    setTimeout(() => card.remove(), 30000);
  }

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
      const key = 'mn.alerts.news.v1';
      const previous = sessionStorage.getItem(key);
      const known = new Set(JSON.parse(previous || '[]'));
      for (const n of high.slice().reverse()) {
        if (known.has(n.id)) continue;
        known.add(n.id);
        if (previous) announce('noticia-alta', {id:n.id, title:n.title_pt || n.title_original, category:n.category,
          publishedAt:n.published_at, source:n.source, url:n.url}, n.category + ' · ' + (n.title_pt || n.title_original));
      }
      sessionStorage.setItem(key, JSON.stringify([...known].slice(-4000)));
    } catch { /* Retry on next poll. */ } finally { newsBusy = false; }
  }

  function dollarWidget(slot) {
    document.querySelector('[data-mn-dollar-widget]')?.remove();
    const card = document.createElement('div');
    card.dataset.mnDollarWidget = 'true';
    card.style.cssText = 'zoom:.9;min-width:0;box-sizing:border-box;background:#050505;border:1px solid #51452e;border-radius:0 0 0 6px;padding:6px;margin:0;min-height:78px;overflow:hidden';
    const container = document.createElement('div');
    container.className = 'tradingview-widget-container';
    container.style.cssText = 'width:100%;height:auto';
    const widget = document.createElement('div');
    widget.className = 'tradingview-widget-container__widget';
    widget.style.cssText = 'width:100%;height:auto';
    container.append(widget);
    const credit = document.createElement('div');
    credit.style.cssText = 'text-align:center;font:13px Arial,sans-serif;padding-top:3px';
    const link = document.createElement('a');
    link.href = 'https://www.tradingview.com/symbols/FX_IDC-USDBRL/';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.style.color = '#8db8ff';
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
    box.prepend(card);
    window.dispatchEvent(new CustomEvent('mundonovo:dolar', {
      detail:{pair:'FX_IDC:USDBRL',scheduledSlot:slot,source:'TradingView Single Ticker'}
    }));
    setTimeout(() => card.remove(), 30000);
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

  if (new URLSearchParams(location.search).get('testeNoticia') === '1') {
    announce('previa-noticia', {}, 'Prévia · Notícia de alta prioridade');
  }
  news(); quote();
  setInterval(news, minute);
  setInterval(quote, 10000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { news(); quote(); } });
}
