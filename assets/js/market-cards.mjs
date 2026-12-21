const image = name => new URL('../images/market-cards/'+name+'.jpg', import.meta.url).href;
const quotePhotos = ['palm','dollar','petroleo'];
const researchPhotos = ['oceano','pacifico','clima','plantacao','producao','b50','fcpo','soja','porto','crude','politica','oferta'];
const conclusionPhotos = ['semana','alta','baixa','perspectiva','riscos'];
function setPhoto(card, name) {
  if (!name || card.dataset.marketPhoto === name) return;
  card.dataset.marketPhoto = name;
  let frame = card.querySelector(':scope > .market-card-photo');
  if (!frame) {
    frame = document.createElement('span');
    frame.className = 'market-card-photo';
    frame.setAttribute('aria-hidden', 'true');
    const img = document.createElement('img');
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    frame.append(img);
    card.prepend(frame);
  }
  frame.querySelector('img').src = image(name);
}
function decorate() {
  document.querySelectorAll('#indicadores .quote').forEach((card,i)=>setPhoto(card,quotePhotos[i]));
  document.querySelectorAll('.research .panel').forEach(card=>{
    const number = Number(card.querySelector('h3')?.textContent.match(/^\s*(\d+)\./)?.[1]);
    setPhoto(card,researchPhotos[number-1]);
  });
  document.querySelectorAll('.conclusions article').forEach((card,i)=>setPhoto(card,conclusionPhotos[i]));
}
decorate();
const quotes = document.getElementById('indicadores');
if (quotes) new MutationObserver(decorate).observe(quotes,{childList:true});
