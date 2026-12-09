const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const origin='http://127.0.0.1:8000';
(async()=>{
 const browser=await chromium.launch();
 try{
  for(const width of [1366,390]){
   const page=await browser.newPage({viewport:{width,height:850},acceptDownloads:true});
   await page.addInitScript(()=>{
    const draw=CanvasRenderingContext2D.prototype.fillText;
    window.drawnText=[];
    CanvasRenderingContext2D.prototype.fillText=function(text,x,y,...args){
     window.drawnText.push([text,x,y,this.textAlign]);
     return draw.call(this,text,x,y,...args);
    };
   });
   const crm=[];
   await page.route('**/functions/v1/**',async route=>{crm.push(route.request().url());await route.abort()});
   await page.addInitScript(()=>localStorage.setItem('mundonovo.v7.homologacao.session','fixture'));
   await page.route('**/portal-v7.html?*',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><iframe src="/tests/calculadora-demo-fixture.html"></iframe>'}));
   await page.goto(origin+'/clientes-comercial.html?demo=1&view=calculadora');
   const calc=page.frameLocator('#officialCalculator').frameLocator('iframe');
   await page.getByText('Calculadora oficial · dados de demonstração · sem gravação no CRM.',{exact:true}).waitFor({timeout:10000});
   const budget=calc.getByLabel('Nº de Orçamento');
   const automatic=await budget.inputValue();
   assert.match(automatic,/^ORC-\d{8}-[A-F0-9]{8}$/);
   assert.equal(await calc.locator('#orig').inputValue(),'1200');
   await calc.locator('#orig').fill('1450');
   await calc.locator('#qty').fill('31000');
   await calc.getByRole('button',{name:'Calcular',exact:true}).click();
   await budget.fill('CLIENTE-014/26');
   await page.getByRole('button',{name:'Salvar cálculo',exact:true}).click();
   await page.getByText('Cálculo salvo nesta sessão.',{exact:true}).waitFor();
   await page.getByRole('button',{name:'Novo cálculo de demonstração'}).click();
   assert.equal(await calc.locator('#orig').inputValue(),'1200');
   await page.getByRole('button',{name:'Revisar proposta',exact:true}).first().click();
   assert.equal(await budget.inputValue(),'CLIENTE-014/26');
   assert.equal(await calc.locator('#orig').inputValue(),'1450');
   assert.equal(await calc.locator('#qty').inputValue(),'31000');
   await calc.locator('#qty').fill('32000');
   await calc.getByRole('button',{name:'Calcular',exact:true}).click();
   await page.getByRole('button',{name:'Atualizar proposta',exact:true}).click();
   await page.getByText('Cálculo salvo nesta sessão.',{exact:true}).waitFor();
   const [dl]=await Promise.all([page.waitForEvent('download'),calc.getByRole('button',{name:'Gerar imagem',exact:true}).click()]);
   assert.match(dl.suggestedFilename(),/^DEMONSTRACAO_.*\.png$/);
   assert.equal(await dl.failure(),null);
   const exported=await page.evaluate(()=>window.drawnText.filter(([text])=>text==='CLIENTE-014/26'));
   assert.deepEqual(exported,[['CLIENTE-014/26',1150,83,'right']]);
   const [savedDownload]=await Promise.all([page.waitForEvent('download'),page.locator('#quoteList').getByRole('button',{name:'Gerar imagem',exact:true}).first().click()]);
   assert.equal(await savedDownload.failure(),null);
   assert.deepEqual(await page.evaluate(()=>window.drawnText.filter(([text])=>text==='CLIENTE-014/26')),[...exported,...exported]);
   assert.deepEqual(crm,[]);
   await page.close();
   console.log('PASS at '+width+'px: automatic and edited budget reference, restore, both PNG downloads, top-right placement and no CRM traffic');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
