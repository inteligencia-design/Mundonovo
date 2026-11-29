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

// B3 regular equities session. Outside the covered calendar, wait for an update.
function dollarSlot(now) {
  const [date, time] = clock.format(now).split(' ');
  const weekday = new Date(date + 'T12:00:00Z').getUTCDay();
  if (date < '2026-11-03' || date > '2027-12-31' || !weekday || weekday === 6 || closed.has(date)) return null;
  const [hour, minutes] = time.split(':').map(Number);
  const open = date === '2027-02-10' ? 13 : 10;
  // Summer schedule ends before 17:01. Last eligible slot is 16:01.
  const lastHour = date >= '2027-03-15' && date < '2027-11-08' ? 16 : 17;
  if (hour < open || hour > lastHour || minutes !== 1) return null;
  return date + '/' + hour;
}

export function startAlerts() {
  const box = document.createElement('aside');
  box.setAttribute('aria-live', 'polite');
  box.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:1000;max-width:min(380px,90vw);max-height:35vh;overflow:auto';
  document.body.append(box);
  function announce(type, detail, message) {
    window.dispatchEvent(new CustomEvent('mundonovo:' + type, {detail}));
    const card = document.createElement('div');
    card.style.cssText = 'background:#111;color:#fff;border:1px solid #d4af37;border-radius:6px;padding:10px;margin:4px;font:14px system-ui';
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

  let quoteBusy = false;
  async function quote() {
    const slot = dollarSlot(new Date());
    if (!slot || document.hidden || quoteBusy || sessionStorage.getItem('mn.alerts.usd.slot') === slot) return;
    quoteBusy = true;
    try {
      const response = await fetch('https://economia.awesomeapi.com.br/json/last/USD-BRL', {
        credentials:'omit', referrerPolicy:'no-referrer', signal:AbortSignal.timeout(8000)
      });
      if (!response.ok) return;
      const {USDBRL: q} = await response.json();
      const value = Number(q.bid), stamp = Number(q.timestamp) * 1000;
      const age = Date.now() - stamp;
      if (!Number.isFinite(value) || value <= 0 || !Number.isFinite(age) || age < -60000 || age > 5 * minute) return;
      if (document.hidden || dollarSlot(new Date()) !== slot) return;
      sessionStorage.setItem('mn.alerts.usd.slot', slot);
      announce('dolar', {pair:'USD/BRL', bid:value, timestamp:new Date(stamp).toISOString(), source:'AwesomeAPI'},
        'Dólar compra · ' + value.toLocaleString('pt-BR', {style:'currency', currency:'BRL',minimumFractionDigits:4}) +
        ' · ' + clock.format(new Date(stamp)).split(' ')[1]);
    } catch { /* Never show an old quote as a new update. */ } finally { quoteBusy = false; }
  }
  news(); quote();
  setInterval(news, minute);
  setInterval(quote, 10000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { news(); quote(); } });
}
