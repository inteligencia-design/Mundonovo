const assert = require('node:assert/strict');
const { chromium } = require('playwright');
(async () => {
 const browser = await chromium.launch();
 try {
  const context = await browser.newContext({acceptDownloads:true});
  const page=await context.newPage();
  await page.goto('http://127.0.0.1:8000/tests/proposal-png-fixture.html');
  await page.waitForFunction(()=>/^(PASS|FAIL)/.test(document.body.innerText));
  const parity=await page.locator('body').innerText();
  assert.match(parity,/^PASS/); console.log(parity);
  for(const viewport of [{width:1366,height:768},{width:390,height:844}]){
   await page.setViewportSize(viewport);
   await page.addInitScript(()=>localStorage.setItem('mundonovo.v7.homologacao.session','demo-fixture'));
   await page.goto('http://127.0.0.1:8000/clientes-comercial.html?v=pipeline-png-20261209&demo=1&view=calculadora');
   const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Gerar imagem',exact:true}).first().click()]);
   assert.match(download.suggestedFilename(),/^DEMONSTRACAO_MundoNovo_Cotacao_\d+-PO-\d{4}\.png$/);
   assert.equal(await download.failure(),null);
   console.log('PNG download OK at '+viewport.width+'px');
  }
 } finally { await browser.close(); }
})().catch(error=>{console.error(error); process.exitCode=1});
