const image = name => new URL('../images/market-cards/'+name+'.jpg', import.meta.url).href;
const quotePhotos = ['palm','dollar','petroleo'];
function topicPhoto(title) {
  const t = title.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  if (/nino|pacifico|chuva|clima/.test(t)) return 'clima';
  if (/biodiesel|b50|petroleo|brent/.test(t)) return 'petroleo';
  if (/concorrente|soja/.test(t)) return 'soja';
  if (/export|import|demanda|politic|semana|risco|oportunidade|pressio|tendencia/.test(t)) return 'porto';
  if (/gapki|mpob|producao|oferta/.test(t)) return 'plantacao';
  return 'palm';
}
function decorate() {
  document.querySelectorAll('#indicadores .quote').forEach((card,i)=>setPhoto(card,quotePhotos[i]||'palm'));
  document.querySelectorAll('.research .panel, .conclusions article').forEach(card=>setPhoto(card,topicPhoto(card.querySelector('h3')?.textContent||'')));
}
function setPhoto(card,name) {
  if(card.dataset.marketPhoto === name) return;
  card.dataset.marketPhoto=name;
  card.style.setProperty('--market-photo','url("'+image(name)+'")');
}
decorate();
const quotes=document.getElementById('indicadores');
if(quotes) new MutationObserver(decorate).observe(quotes,{childList:true});
