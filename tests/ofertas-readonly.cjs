const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch();
 try{
 for(const width of [1366,390]){
  const page=await browser.newPage({viewport:{width,height:850}});
  await page.addInitScript(()=>localStorage.setItem('mundonovo.v7.homologacao.session','fixture'));
  await page.route('**/functions/v1/mn-crm-clientes',route=>route.fulfill({json:{companies:[],deals:[],canWrite:false}}));
  const rows=[['2026-06-22','ICOF','RBDPO','Jul',100,null,null],['2026-07-01','ICOF','RBDPO','Jul',125,100,'2026-06-22'],['2026-06-23','Golden (GAR)','RBDPO','Jul',150,null,null]];
  let writes=0;
  await page.route('**/functions/v1/mn-ofertas-historico',route=>{
   assert.equal(route.request().headers().authorization,'Bearer fixture');
   if(route.request().method()==='POST'){
    writes++;
    const {date,product,changes}=route.request().postDataJSON();
    assert.equal(date,'2026-07-01');assert.equal(product,'RBDPO');
    assert.deepEqual(changes,[{supplier:'Golden (GAR)',delivery:'Jul',price:118.25}]);
    rows.push([date,'Golden (GAR)',product,'Jul',118.25,null,null]);
    return route.fulfill({json:{saved:1}});
   }
   return route.fulfill({json:{rows}});
  });
  await page.goto('http://127.0.0.1:8000/clientes-comercial.html?view=ofertas');
  await page.locator('#offerEntry').waitFor();
  assert.equal(await page.locator('#offerAnnualChart').count(),0);
  assert.equal(await page.locator('#offerSummary').count(),0);
  assert.match(await page.locator('#offerMonthlyChange').innerText(),/Julho.*ICOF \+25%.*Golden —/);
  await page.locator('#offerAnnualLine').press('Home');
  await page.locator('#offerAnnualLine').press('ArrowRight');
  assert.match(await page.locator('#offerAnnualTooltip').innerText(),/Vs. mês anterior.*\+25%/);
  const names=await page.locator('#offerProduct option').allTextContents();
  assert.deepEqual(names,['RBDPO — Óleo de palma','RBDPS — Estearina de palma','RBDPKO — Óleo de palmiste','RBDPKS — Estearina de palmiste']);
  await page.locator('#offerHistoryIcof').selectOption('2026-06-22');
  await page.locator('#offerHistoryGolden').selectOption('2026-06-23');
  assert.match(await page.locator('#offerTableIcof').innerText(),/22\/06\/2026/);
  assert.match(await page.locator('#offerTableGolden').innerText(),/23\/06\/2026/);
  assert.equal(await page.locator('#offerDate').inputValue(),'2026-07-01');
  assert.equal(await page.getByRole('textbox',{name:'ICOF Jul',exact:true}).inputValue(),'125');
  await page.locator('#offerProduct').selectOption('RBDPS');
  assert.equal(await page.locator('#offerHistoryGolden').isEnabled(),false);
  await page.locator('#offerProduct').selectOption('RBDPO');
  await page.getByRole('textbox',{name:'Golden (GAR) Jul',exact:true}).fill('118,25');
  await page.getByRole('button',{name:'Salvar preços do dia'}).click();
  await page.getByText('Preços salvos. Confira os valores nas tabelas abaixo.',{exact:true}).waitFor();
  assert.match(await page.locator('#offerTableGolden').innerText(),/118,25/);
  await page.reload();
  await page.locator('#offerEntry').waitFor();
  assert.equal(await page.getByRole('textbox',{name:'Golden (GAR) Jul',exact:true}).inputValue(),'118,25');
  assert.equal(writes,1);
  await page.close();
  console.log('PASS '+width+'px: month-over-month values, removed summary, authenticated save and verification after reload');
 }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
