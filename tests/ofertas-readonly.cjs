const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch();
 try{
  for(const width of [1366,390]){
   const page=await browser.newPage({viewport:{width,height:850}});
   await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:8000/')?route.continue():route.abort());
   await page.addInitScript(()=>localStorage.setItem('mundonovo.v7.homologacao.session','fixture'));
   await page.addInitScript(()=>{
    const dash=CanvasRenderingContext2D.prototype.setLineDash;
    window.trendsDrawn=0;
    window.annualGridStrokes=0;window.glowingPoints=0;
    const stroke=CanvasRenderingContext2D.prototype.stroke,arc=CanvasRenderingContext2D.prototype.arc;
    CanvasRenderingContext2D.prototype.stroke=function(...args){if(this.canvas.id==='offerAnnualLine'&&this.strokeStyle==='#343740')window.annualGridStrokes++;return stroke.apply(this,args);};
    CanvasRenderingContext2D.prototype.arc=function(...args){if(this.canvas.id==='offerAnnualLine'&&this.shadowBlur===14)window.glowingPoints++;return arc.apply(this,args);};
    CanvasRenderingContext2D.prototype.setLineDash=function(pattern){
     if(this.canvas.id==='offerAnnualLine'&&pattern.join(',')==='6,5')window.trendsDrawn++;
     return dash.call(this,pattern);
    };
   });
   const url='http://127.0.0.1:8000/clientes-comercial.html?view=ofertas';
   await page.goto(url+'&demo=1');
   await page.locator('#offerAnnual').waitFor();
   assert.equal(await page.locator('#offerAnnualChart tbody tr').count(),12);
   assert.ok(await page.locator('#offerPrices').isVisible());
   const line=page.locator('#offerAnnualLine');
   assert.ok(await line.isVisible());
   const box=await line.boundingBox();
   const stage=await page.locator('#offerAnnualStage').boundingBox();
   assert.ok(Math.abs(box.width-stage.width)<=1);
   await line.hover({position:{x:77,y:50}});
   const tooltip=page.locator('#offerAnnualTooltip');
   assert.match(await tooltip.innerText(),/Janeiro.*ICOF.*Golden/s);
   assert.equal(await page.evaluate(()=>window.annualGridStrokes),0);
   assert.ok(await page.evaluate(()=>window.glowingPoints>=2));
   assert.notEqual(await page.locator('#offerAnnualStage').evaluate(el=>getComputedStyle(el).boxShadow),'none');
   await line.focus();
   await line.press('End');
   assert.match(await tooltip.innerText(),/Dezembro/);
   await line.press('Escape');
   assert.equal(await tooltip.isVisible(),false);
   assert.ok(await page.evaluate(()=>window.trendsDrawn>=2));
   await page.goto(url);
   const rows=[['2026-01-02','ICOF','RBDPO','Mar',98,null,null],['2026-01-02','GAR','RBDPO','Mar',100,null,null],['2026-01-02','GAR','RBDPO','Abr',50,null,null],['2026-02-02','ICOF','RBDPO','Mar',104,null,null],['2026-02-02','GAR','RBDPO','Mar',100,null,null]];
   await page.locator('#offerFile').setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'mundo-novo-ofertas-v1',rows}))});
   await page.locator('#offerAnnual').waitFor();
   assert.match(await page.locator('#offerAnnualMetrics').innerText(),/\+1%/);
   assert.ok(await page.locator('#offerAnnualLine').isVisible());
   const jan=page.locator('#offerAnnualChart tbody tr').first();
   assert.equal(await jan.locator('td').nth(2).innerText(),'98');
   assert.equal(await jan.locator('td').nth(3).innerText(),'100');
   assert.equal(await page.locator('#offerAnnualChart tbody tr').nth(2).locator('td').nth(3).innerText(),'—');
   await page.locator('#offerAnnualMonth').selectOption('01');
   assert.match(await page.locator('#offerAnnualMetrics').innerText(),/-2%/);
   assert.match(await page.locator('#offerAnnualMetrics').innerText(),/Preço médio ICOF\s+98/);
   await page.locator('#offerAnnualProduct').selectOption('RBDPO');
   await page.locator('#offerAnnualMonth').selectOption('03');
   assert.match(await page.locator('#offerAnnualNote').innerText(),/Sem pares comparáveis/);
   assert.equal(await page.locator('#offerDate').inputValue(),'2026-02-02');
   await page.close();
   console.log('PASS '+width+'px: monthly mean lines and matched prices, month/product filters and missing data');
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
