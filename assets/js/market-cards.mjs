const image = name => new URL('../images/market-cards/'+name+'.jpg', import.meta.url).href;
const quotePhotos = ['palm','dollar','petroleo'];
const researchPhotos = ['oceano','pacifico','clima','plantacao','producao','b50','fcpo','soja','porto','crude','politica','oferta'];
const conclusionPhotos = ['semana','alta','baixa','perspectiva','riscos'];
function setPhoto(card, name) {
  if (!name || card.dataset.marketPhoto === name) return;
  card.dataset.marketPhoto = name;
  card.style.setProperty('--market-photo','url("'+image(name)+'")');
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
