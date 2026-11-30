"""Patch the existing homologation portal shell without replacing its other cards.
Invoke against a checkout of the HOMOLOGATION repository only.
"""
from pathlib import Path
import sys

def patch(html):
    # Existing old homologation file has a duplicated complete document. Patch only
    # the first document after checking that any second document is identical.
    if html.count("<!doctype html>") == 2:
        first, second = html.split("<!doctype html>")[1:]
        if first.strip() != second.strip():
            raise ValueError("Documentos duplicados divergem; revisar manualmente antes de publicar")
        html="<!doctype html>"+first
    if html.count("const sections=['home','quotes','supply','news','intelligence'];")!=1:
        raise ValueError("Lista de telas mudou; revisar integração")
    html=html.replace("const sections=['home','quotes','supply','news','intelligence'];",
                      "const sections=['home','quotes','supply','news','intelligence','comex'];")
    marker=" const response=await api('screen');"
    if html.count(marker)!=1:
        raise ValueError("Rota de tela mudou")
    route="""
 if(screen==='comex'){
  const validation=await api('validate');
  if(validation.status===401){localStorage.removeItem(key);login();return}
  if(validation.status!==204){notice.textContent='Não foi possível validar a sessão.';return}
  const frame=document.createElement('iframe');frame.title='Mundo Comex | Card 11';
  frame.src='./homologacao/mundo-comex.html';
  document.body.append(frame);notice.textContent='';return;
 }
"""
    html=html.replace(marker,route+marker)
    marker="const footer=doc.createElement('footer');"
    if html.count(marker)!=1:
        raise ValueError("Estrutura de home mudou")
    addition="""
 const card11=doc.createElement('a');card11.href=new URL('?page=comex',location.href).href;
 card11.target='_top';card11.id='mn-comex-card11';
 card11.style.cssText='display:block;margin:10px auto;padding:20px;max-width:calc(100% - 24px);box-sizing:border-box;background:#080808;color:#fff;border:1px solid #D4AF37;border-radius:10px;text-decoration:none;font:700 18px system-ui;transition:box-shadow .25s';
 const title11=doc.createElement('div');title11.textContent='11 | MUNDO COMEX';
 const sub11=doc.createElement('div');sub11.textContent='Inteligência Global de Comércio Exterior e Commodities';
 sub11.style.cssText='font-size:12px;color:#95A2AA;margin-top:6px';
 card11.append(title11,sub11);
 card11.addEventListener('mouseenter',()=>card11.style.boxShadow='inset 0 0 22px #D4AF3766');
 card11.addEventListener('mouseleave',()=>card11.style.boxShadow='none');
 doc.body.append(card11);
 """
    html=html.replace(marker,addition+marker)
    # The inserted link points to the shell origin rather than the production base.
    return html

if __name__=="__main__":
    path=Path(sys.argv[1])
    if path.name!="portal-v7.html":
        raise ValueError("Informe portal-v7.html da homologação")
    result=patch(path.read_text(encoding="utf-8"))
    out=Path(sys.argv[2])
    out.parent.mkdir(parents=True,exist_ok=True)
    out.write_text(result,encoding="utf-8")
