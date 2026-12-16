import {createServer} from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,extname,sep,join} from 'node:path';
import {tmpdir} from 'node:os';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const root=resolve(process.cwd()),temp=resolve(tmpdir(),'mundo-novo-story');
const mime={'.html':'text/html','.js':'text/javascript','.json':'application/json','.svg':'image/svg+xml','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png'};
const server=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://localhost'),file=resolve(root,'.'+decodeURIComponent(url.pathname));
    if(!file.startsWith(root+sep))throw Error('path');
    const bytes=await readFile(file);res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream'});res.end(bytes);
  }catch{res.writeHead(404);res.end();}
});
await mkdir(temp,{recursive:true});await mkdir(resolve(root,'stories'),{recursive:true});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
let browser;
try{
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  const page=await browser.newPage();
  await page.goto('http://127.0.0.1:'+server.address().port+'/stories/render.html');
  await page.waitForFunction(()=>!!window.MundoNovoResumo);
  const data=await page.evaluate(()=>window.MundoNovoResumo.load());
  for(const layer of ['all','background','overlay']){
    const png=await page.evaluate(async({data,layer})=>{
      const canvas=document.createElement('canvas');
      await window.MundoNovoResumo.render(canvas,'story',data,layer);
      return canvas.toDataURL('image/png').split(',')[1];
    },{data,layer});
    await writeFile(layer==='all'?resolve(root,'stories/latest.png'):join(temp,layer+'.png'),Buffer.from(png,'base64'));
  }
  const caption=await page.evaluate(data=>window.MundoNovoResumo.caption(data),data);
  await writeFile(resolve(root,'stories/latest.txt'),caption+'\n','utf8');
}finally{if(browser)await browser.close();server.close();}
