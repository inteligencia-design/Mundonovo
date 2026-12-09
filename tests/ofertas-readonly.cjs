const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch();
 try{
 for(const width of [1366,390]){
  const page=await browser.newPage({viewport:{width,height:850}});
  const writes=[];
  await page.route('**/*',async route=>{if(route.request().method()!=='GET')writes.push(route.request().url());if(!route.request().url().startsWith('http://127.0.0.1:8000/'))return route.abort();await route.continue();});
  await page.addInitScript(()=>localStorage.setItem('mundonovo.v7.homologacao.session','fixture'));
  await page.goto('http://127.0.0.1:8000/clientes-comercial.html?demo=1&view=ofertas');
  const payload={format:'mundo-novo-ofertas-v1',source:'Dados de teste',rows:[['2026-12-08','ICOF','RBDPO','Jan',100,80,'2026-12-07'],['2026-12-08','ICOF','RBDPO','Fev',130,null,null],['2026-12-07','ICOF','RBDPO','Jan',80,null,null],['2026-12-07','GAR','RBDPO','Jan',90,null,null],['2026-12-07','Golden Agri','RBDPS','Jan',120,null,null]]};
  await page.locator('#offerFile').setInputFiles({name:'teste.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(payload))});
  await page.locator('#offerPrices').waitFor({state:'visible'});
  await page.locator('#offerSpread').waitFor({state:'visible'});
  assert.match(await page.locator('#offerSpreadNote').innerText(),/1 dias com ICOF menor/);
  assert.equal(await page.locator('#offerTableIcof tbody tr').count(),2);
  assert.match(await page.locator('#offerTableGolden').innerText(),/Sem cotação/);
  await page.locator('#offerDate').selectOption('2026-12-07');
  assert.equal(await page.locator('#offerTableGolden tbody tr').count(),1);
  assert.match(await page.locator('#offerTableGolden tbody tr').innerText(),/90/);
  await page.locator('#offerProduct').selectOption('RBDPS');
  assert.match(await page.locator('#offerSpreadNote').innerText(),/Sem preços dos dois fornecedores/);
  assert.equal(await page.locator('#offerSpread').isVisible(),false);
  assert.equal(await page.locator('#offerTableGolden tbody tr').count(),1);
  assert.deepEqual(writes,[]);
  await page.close();
  console.log('PASS at '+width+'px: historical price and spread, comparison by matching period, separate daily tables, absent quote handling and no writes');
 }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
