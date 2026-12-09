const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch();
 try{
  for(const width of [1366,390]){
   const page=await browser.newPage({viewport:{width,height:850},acceptDownloads:true});
   const crm=[];
   await page.route('**/functions/v1/**',async route=>{crm.push(route.request().url());await route.abort()});
   await page.addInitScript(()=>{
    localStorage.setItem('mundonovo.v7.homologacao.session','fixture');
    window.drawnText=[];
    const draw=CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText=function(text,...args){window.drawnText.push(text);return draw.call(this,text,...args)};
   });
   await page.route('**/portal-v7.html?*',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><iframe src="/tests/calculadora-demo-fixture.html"></iframe>'}));
   await page.goto('http://127.0.0.1:8000/clientes-comercial.html?demo=1&view=calculadora');
   await page.getByText('Calculadora oficial · dados de demonstração · sem gravação no CRM.',{exact:true}).waitFor({timeout:10000});
   const frame=page.frameLocator('#officialCalculator').frameLocator('iframe');
   const button=frame.locator('#saveAdjustedProposal');
   const row=page.locator('#quoteList tbody tr').first();
   const review=row.getByRole('button',{name:'Revisar proposta',exact:true});
   assert.equal(await button.isVisible(),false);
   await review.click();
   assert.equal(await button.isVisible(),true);
   const price=await row.locator('td').nth(4).innerText();
   await frame.getByLabel('Nº de Orçamento').fill('ORC-AJUSTADO/26');
   await button.click();
   await frame.getByText('Proposta ajustada salva nesta sessão.',{exact:true}).waitFor();
   assert.equal(await button.isVisible(),false);
   assert.match(await row.innerText(),/01\/PO\/\d{4}.*R2/s);
   assert.equal(await row.locator('td').nth(4).innerText(),price);
   const [download]=await Promise.all([page.waitForEvent('download'),row.getByRole('button',{name:'Gerar imagem',exact:true}).click()]);
   assert.equal(await download.failure(),null);
   assert.ok(await page.evaluate(()=>window.drawnText.includes('ORC-AJUSTADO/26')));
   await review.click();
   assert.equal(await frame.getByLabel('Nº de Orçamento').inputValue(),'ORC-AJUSTADO/26');
   await frame.locator('#qty').fill('32000');
   await button.click();
   await frame.getByText('Calcule novamente antes de salvar.',{exact:true}).waitFor();
   await frame.getByRole('button',{name:'Calcular',exact:true}).click();
   await button.click();
   await frame.getByText('Proposta ajustada salva nesta sessão.',{exact:true}).waitFor();
   assert.match(await row.innerText(),/R3/);
   assert.notEqual(await row.locator('td').nth(4).innerText(),price);
   await review.click();
   assert.equal(await button.isVisible(),true);
   page.once('dialog',dialog=>dialog.accept());
   await row.locator('select').selectOption({label:'Aprovada'});
   assert.equal(await button.isVisible(),false);
   await page.getByRole('button',{name:'Novo cálculo de demonstração'}).click();
   assert.equal(await button.isVisible(),false);
   assert.deepEqual(crm,[]);
   await page.close();
   console.log('PASS at '+width+'px: revision-only button; reference-only save; PNG; pricing validation; no CRM traffic');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
