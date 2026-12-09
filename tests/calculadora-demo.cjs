const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch();
 try{
  for(const width of [1366,390]){
   const page=await browser.newPage({viewport:{width,height:850}});
   const crm=[];
   await page.route('**/functions/v1/**',async route=>{crm.push(route.request().url());await route.abort()});
   await page.addInitScript(()=>localStorage.setItem('mundonovo.v7.homologacao.session','fixture'));
   await page.route('**/portal-v7.html?*',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><iframe src="/tests/calculadora-demo-fixture.html"></iframe>'}));
   await page.goto('http://127.0.0.1:8000/clientes-comercial.html?demo=1&view=calculadora');
   await page.getByText('Calculadora oficial · dados de demonstração · sem gravação no CRM.',{exact:true}).waitFor({timeout:10000});
   const frame=page.frameLocator('#officialCalculator').frameLocator('iframe');
   const row=page.locator('#quoteList tbody tr').first();
   await page.getByRole('columnheader',{name:'Quantidade',exact:true}).waitFor();
   assert.equal(await row.locator('td').nth(4).innerText(),'28 t');
   for(const [kg,t,revision] of [['34000','34 t','R2'],['340000','340 t','R3']]){
    await row.getByRole('button',{name:'Revisar proposta',exact:true}).click();
    await frame.locator('#qty').fill(kg);
    await frame.getByRole('button',{name:'Calcular',exact:true}).click();
    await frame.getByRole('button',{name:'Salvar proposta ajustada',exact:true}).click();
    await frame.getByText('Proposta ajustada salva nesta sessão.',{exact:true}).waitFor();
    assert.equal(await row.locator('td').nth(4).innerText(),t);
    assert.match(await row.locator('td').first().innerText(),new RegExp(revision));
    const link=await row.locator('td').nth(7).innerText();
    assert.match(link,/Aurora Exemplo.*Óleo de palma/);
    assert.doesNotMatch(link,/20 t/);
   }
   assert.deepEqual(crm,[]);
   await page.close();
   console.log('PASS at '+width+'px: demo revisions update 28 t to 34 t and 340 t; linked opportunity stays visible without stale 20 t');
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
