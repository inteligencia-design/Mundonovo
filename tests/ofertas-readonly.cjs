const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch();
 try{
  for(const width of [1366,390]){
   const page=await browser.newPage({viewport:{width,height:850}});
   await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:8000/')?route.continue():route.abort());
   await page.addInitScript(()=>localStorage.setItem('mundonovo.v7.homologacao.session','fixture'));
   const url='http://127.0.0.1:8000/clientes-comercial.html?view=ofertas';
   await page.goto(url+'&demo=1');
   await page.locator('#offerAnnual').waitFor();
   assert.equal(await page.locator('#offerAnnualChart tbody tr').count(),12);
   assert.ok(await page.locator('#offerPrices').isVisible());
   await page.goto(url);
   const rows=[['2026-01-02','ICOF','RBDPO','Mar',98,null,null],['2026-01-02','GAR','RBDPO','Mar',100,null,null],['2026-01-02','GAR','RBDPO','Abr',50,null,null],['2026-02-02','ICOF','RBDPO','Mar',104,null,null],['2026-02-02','GAR','RBDPO','Mar',100,null,null]];
   await page.locator('#offerFile').setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'mundo-novo-ofertas-v1',rows}))});
   await page.locator('#offerAnnual').waitFor();
   assert.match(await page.locator('#offerAnnualMetrics').innerText(),/\+1%/);
   await page.locator('#offerAnnualMonth').selectOption('01');
   assert.match(await page.locator('#offerAnnualMetrics').innerText(),/-2%/);
   await page.locator('#offerAnnualMonth').selectOption('03');
   assert.match(await page.locator('#offerAnnualNote').innerText(),/Sem pares comparáveis/);
   assert.equal(await page.locator('#offerDate').inputValue(),'2026-02-02');
   await page.close();
   console.log('PASS '+width+'px: annual dashboard, matching delivery, month filter, missing data and independent daily history');
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
