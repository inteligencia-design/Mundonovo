const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch();
 try{
 for(const width of [1366,390]){
  const page=await browser.newPage({viewport:{width,height:850}});
  await page.addInitScript(()=>localStorage.setItem('mundonovo.v7.homologacao.session','fixture'));
  await page.route('**/functions/v1/mn-crm-clientes',route=>route.fulfill({json:{companies:[],deals:[],canWrite:false}}));
  let requested=0;
  await page.route('**/functions/v1/mn-ofertas-historico',route=>{
   requested++;
   assert.equal(route.request().method(),'GET');
   assert.equal(route.request().headers().authorization,'Bearer fixture');
   return route.fulfill({json:{rows:[['2026-05-20','ICOF','RBDPO','Jul',50,null,null],['2026-06-22','ICOF','RBDPO','Jul',100,null,null],['2026-12-08','ICOF','RBDPO','Jan',125,null,null]]}});
  });
  await page.goto('http://127.0.0.1:8000/clientes-comercial.html?demo=1&view=ofertas');
  await page.locator('#offerAnnual').waitFor();
  assert.equal(new URL(page.url()).searchParams.has('demo'),false);
  assert.equal(requested,1);
  assert.equal(await page.locator('#offerAnnualChart tbody tr').count(),7);
  assert.match(await page.locator('#offerStatus').innerText(),/2 cotações reais.*01\/06\/2026.*08\/12\/2026/);
  assert.ok(await page.locator('#offerAnnualLine').isVisible());
  assert.match(await page.locator('#offerAnnualNote').innerText(),/Sem pares comparáveis/);
  assert.equal(await page.locator('#offerAnnualChart tbody tr').first().locator('td').nth(2).innerText(),'100');
  assert.equal(await page.locator('#offerAnnualChart tbody tr').first().locator('td').nth(3).innerText(),'—');
  await page.locator('#offerAnnualLine').press('Home');
  assert.match(await page.locator('#offerAnnualTooltip').innerText(),/Junho.*ICOF 100.*Golden —/s);
  assert.equal(await page.locator('#offerFile').count(),0);
  await page.close();
  console.log('PASS '+width+'px: private automatic history, June start, no fictitious prices, single-supplier graph');
 }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
