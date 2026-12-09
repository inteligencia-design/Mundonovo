const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch();
 try{
  for(const width of [1366,390]){
   const page=await browser.newPage({viewport:{width,height:850}});
   const writes=[];
   await page.route('**/*',route=>{if(route.request().method()!=='GET')writes.push(route.request().url());return route.request().url().startsWith('http://127.0.0.1:8000/')?route.continue():route.abort();});
   await page.addInitScript(()=>localStorage.setItem('mundonovo.v7.homologacao.session','fixture'));
   await page.goto('http://127.0.0.1:8000/clientes-comercial.html?demo=1&view=ofertas');
   await page.locator('#offerPrices').waitFor({state:'visible'});
   await page.locator('#offerSpread').waitFor({state:'visible'});
   assert.equal(await page.locator('#offerImport').isVisible(),false);
   assert.equal(await page.locator('#offerEntryGrid tbody tr').count(),12);
   const entry=page.getByRole('textbox',{name:'ICOF Jan',exact:true});
   const other=page.getByRole('textbox',{name:'Golden (GAR) Jan',exact:true});
   await entry.fill('1701,25');await other.fill('1720,50');
   await page.getByRole('button',{name:'Salvar ofertas do dia'}).click();
   await page.getByText('Ofertas fictícias salvas. Gráficos e tabelas atualizados.',{exact:true}).waitFor();
   assert.match(await page.locator('#offerTableIcof').innerText(),/1[.]701,25/);
   assert.match(await page.locator('#offerTableGolden').innerText(),/1[.]720,5/);
   await page.reload();
   assert.equal(await entry.inputValue(),'1701,25');
   await other.fill('');
   await page.getByRole('button',{name:'Salvar ofertas do dia'}).click();
   assert.doesNotMatch(await page.locator('#offerTableGolden').innerText(),/1[.]720,5/);
   assert.deepEqual(writes,[]);
   await page.close();
   console.log('PASS '+width+'px: automatic charts, editable monthly grid, save, reload, empty quote and no writes');
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
