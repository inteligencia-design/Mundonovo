const {chromium}=require('playwright');
const fs=require('node:fs');
const routes=[
  ['login','index.html'],
  ['quotes-direct','calculadora.html?direct=1'],
  ['stocks-direct','teste-bolsas.html'],
  ['shipping-direct','logistica.html'],
  ['refineries-direct','refinarias.html'],
  ['contracts-direct','contratos.html'],
  ['products-direct','outros-produtos.html'],
  ['curve-direct','curva-mensal.html']
];
(async()=>{
  const browser=await chromium.launch();
  const results=[];
  fs.mkdirSync('layout-report',{recursive:true});
  try {
    for(const [width,height] of [[1920,1080],[1366,768],[1280,800],[390,844]]) {
      for(const [route,path] of routes) {
        const page=await browser.newPage({viewport:{width,height}});
        const errors=[];
        page.on('pageerror',e=>errors.push(e.message));
        try {
          await page.goto('http://127.0.0.1:8000/'+path,{waitUntil:'domcontentloaded',timeout:45000});
          await page.waitForSelector('#login #submit',{timeout:10000});
          await page.waitForTimeout(400);
          const metrics=await page.evaluate(()=>({
            width:innerWidth,
            documentWidth:document.documentElement.scrollWidth,
            loginVisible:!!document.querySelector('#login'),
            logoLoaded:(document.querySelector('.brand-logo')?.naturalWidth||0)>0,
            videoConfigured:!!document.querySelector('video[autoplay][muted][loop][playsinline]'),
            inputs:[...document.querySelectorAll('#login input')].length,
            url:location.href
          }));
          await page.screenshot({path:'layout-report/'+route+'-'+width+'.png',fullPage:true,timeout:30000});
          const direct=route!=='login';
          const redirected=!direct||metrics.url.includes('/index.html?next=portal-v7.html');
          results.push({route,width,height,metrics,errors,failed:metrics.documentWidth>width+3||!metrics.loginVisible||!metrics.logoLoaded||!metrics.videoConfigured||metrics.inputs<2||!redirected||errors.length>0});
        } catch(e) {
          results.push({route,width,height,failed:true,error:e.message});
        } finally {
          await page.close();
        }
      }
    }
  } finally {
    await browser.close();
    fs.writeFileSync('layout-report/results.json',JSON.stringify(results,null,2));
    console.log(JSON.stringify(results,null,2));
    if(results.some(r=>r.failed))process.exitCode=1;
  }
})().catch(e=>{console.error(e);process.exitCode=1});
