const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch();
 try{
  for(const width of [1366,390]){
   const page=await browser.newPage({viewport:{width,height:850}});
   const externalWrites=[];
   await page.route('**/*',async route=>{if(route.request().method()!=='GET')externalWrites.push(route.request().url());if(!route.request().url().startsWith('http://127.0.0.1:8000/'))return route.abort();await route.continue();});
   await page.addInitScript(()=>localStorage.setItem('mundonovo.v7.homologacao.session','fixture'));
   await page.goto('http://127.0.0.1:8000/clientes-comercial.html?demo=1');
   const icon=page.getByRole('button',{name:'Sugestão de Oferta de Preços',exact:true});
   await icon.click();
   const section=page.locator('#ofertas');
   await section.getByRole('heading',{name:'Sugestão de Oferta de Preços',exact:true}).waitFor();
   assert.equal(await section.locator('tbody tr').count(),0);
   const payload={format:'mundo-novo-ofertas-v1',source:'Dados de teste',rows:[['2026-12-07','A','RBDPO','Jan',100,80,'2026-12-04'],['2026-12-07','B','RBDPS','Fev',50,null,null],['2026-12-04','A','RBDPO','Jan',80,null,null]]};
   await section.locator('#offerFile').setInputFiles({name:'teste.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(payload))});
   await section.getByText('3 ofertas carregadas de Dados de teste. Consulta nesta sessão.',{exact:true}).waitFor();
   assert.equal(await section.locator('#offerDate').inputValue(),'2026-12-07');
   assert.equal(await section.locator('tbody tr').count(),2);
   assert.match(await section.locator('tbody tr').first().innerText(),/\+25%/);
   await section.locator('#offerProduct').selectOption('RBDPS');
   assert.equal(await section.locator('tbody tr').count(),1);
   await section.locator('#offerProduct').selectOption('');
   await section.locator('#offerDate').selectOption('2026-12-04');
   assert.equal(await section.locator('tbody tr').count(),1);
   assert.deepEqual(externalWrites,[]);
   await page.close();
   console.log('PASS at '+width+'px: navigation, import, filters, source date and no remote writes');
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
