"""Generate a deployment package for the existing homologation portal.
Run in the development branch. Does not alter a live repository.
Public statistical data only; portal session controls UI, not public GitHub files.
"""
from pathlib import Path
import shutil, sys, re

ROOT = Path(__file__).resolve().parents[1]
TARGET = Path(sys.argv[1]).resolve() if len(sys.argv)>1 else ROOT/"homologacao"/"package"
if TARGET == ROOT or TARGET in ROOT.parents:
    raise SystemExit("Use a separate destination directory")
TARGET.mkdir(parents=True, exist_ok=True)
for name in ["mundo-comex.html"]:
    src=ROOT/"homologacao"/name
    out=TARGET/"homologacao"/name
    out.parent.mkdir(parents=True,exist_ok=True)
    shutil.copy2(src,out)
for name in ["ncm-catalog.json","methanol.json","validation-report.json","biodiesel-anp.json"]:
    src=ROOT/"homologacao"/"data"/name
    if src.exists():
        out=TARGET/"homologacao"/"data"/name
        out.parent.mkdir(parents=True,exist_ok=True)
        shutil.copy2(src,out)
for name in ["mundo-comex.json","usd-brl-open-history.json","brent-open-history.json","wti-open-history.json",
             "natural-gas-history.json","usda-soybean-oil.json","cpo-history.json","mpob-weekly-prices.json"]:
    out=TARGET/"data"/name
    out.parent.mkdir(parents=True,exist_ok=True)
    shutil.copy2(ROOT/"data"/name,out)
out=TARGET/"assets"/"mundonovo-trade-logo-oficial.svg"
out.parent.mkdir(parents=True,exist_ok=True)
shutil.copy2(ROOT/"assets"/out.name,out)
page=TARGET/"homologacao"/"mundo-comex.html"
s=page.read_text(encoding="utf-8")
marker="<header>"
if s.count(marker)!=1:
    raise ValueError("Marcador de header inválido")
s=s.replace(marker,'<div id="sessionNotice" role="status" style="padding:16px">Validando sessão…</div><div id="comexPortalContent" hidden><header>',1)
s=s.replace("</main>","</main></div>",1)
s=s.replace("<small>Homologação isolada · Estatísticas públicas</small>",'<small>Homologação isolada · Estatísticas públicas · <a href="../portal-v7.html" target="_top" style="color:#D4AF37">Voltar ao portal</a></small>',1)
startup="render();cached();loadMarkets();loadNcm();request('/general/dates/updated')"
if s.count(startup)!=1:
    raise ValueError("Inicialização não reconhecida")
s=s.replace(startup,"startAfterPortalValidation()",1)
# Reconstruct the last expression as an async boot function, preserving direct MDIC update.
suffix=".then(d=>{let latest=String(d.year)+'-'+String(d.monthNumber).padStart(2,'0');if(/^\\d{4}-\\d{2}$/.test(latest)){$('to').max=latest;$('to').value=latest}}).catch(()=>{});"
if s.count("startAfterPortalValidation()"+suffix)!=1:
    raise ValueError("Inicialização inesperada")
s=s.replace("startAfterPortalValidation()"+suffix,"startAfterPortalValidation();",1)
gate="""
async function startAfterPortalValidation(){
 const key='mundonovo.v7.homologacao.session';
 let token;
 const notice=document.getElementById('sessionNotice'), content=document.getElementById('comexPortalContent');
 const login=()=>{sessionStorage.setItem('mn.v7.return','comex');window.top.location.assign('../portal-v7.html?page=comex')};
 try{
  token=localStorage.getItem(key);
  if(!token){notice.textContent='Sessão ausente. Entre pelo portal.';login();return}
  const r=await fetch('https://hdsjwbgnlfqgnlidthrc.supabase.co/functions/v1/portal-v7',{method:'POST',cache:'no-store',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action:'validate'})});
  if(r.status===401){if(localStorage.getItem(key)===token)localStorage.removeItem(key);login();return}
  if(r.status!==204||localStorage.getItem(key)!==token)throw Error('Sessão não validada');
  content.hidden=false;notice.hidden=true;
  render();cached();loadMarkets();loadNcm();
  request('/general/dates/updated').then(d=>{let latest=String(d.year)+'-'+String(d.monthNumber).padStart(2,'0');if(/^\\d{4}-\\d{2}$/.test(latest)){$('to').max=latest;$('to').value=latest}}).catch(()=>{});
 }catch(e){content.hidden=true;notice.hidden=false;notice.textContent='Não foi possível validar o acesso. Volte ao portal e tente novamente.'}
}
"""
s=s.replace("</script></html>",gate+"</script></html>")
page.write_text(s,encoding="utf-8")
print("Pacote de homologação criado em",TARGET)
