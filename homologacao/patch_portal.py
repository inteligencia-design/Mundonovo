"""Patch the existing homologation portal shell without replacing its other cards.
Invoke against a checkout of the HOMOLOGATION repository only.
"""
from pathlib import Path
import sys, re

def patch(html):
    # The old homologation shell contains two documents, differing only in the
    # logout footer presentation. Preserve the first (the script executed first).
    docs=re.split(r"(?m)(?=^<!doctype html><html)",html)
    docs=[d for d in docs if d.strip()]
    if len(docs)==2:
        first,second=docs
        a=[line for line in first.strip().splitlines() if not line.startswith(" if(screen==='home'){")]
        b=[line for line in second.strip().splitlines() if not line.startswith(" if(screen==='home'){")]
        if a!=b:
            raise ValueError("Documentos duplicados divergem além do rodapé; revisar")
        html=first
    elif len(docs)!=1:
        raise ValueError("Estrutura HTML inesperada")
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
 card11.id='mn-comex-card11';
 card11.style.cssText='display:block;margin:10px auto;padding:20px;max-width:calc(100% - 24px);box-sizing:border-box;background:#080808;color:#fff;border:1px solid #D4AF37;border-radius:10px;text-decoration:none;font:700 18px system-ui;transition:box-shadow .25s';
 const title11=doc.createElement('div');title11.textContent='11 | MUNDO COMEX';
 const sub11=doc.createElement('div');sub11.textContent='Inteligência Global de Comércio Exterior e Commodities';
 sub11.style.cssText='font-size:12px;color:#95A2AA;margin-top:6px';
 card11.append(title11,sub11);
 const cs=doc.createElement('style');cs.textContent='#mn-comex-card11:hover{box-shadow:inset 0 0 22px #D4AF3766}';doc.head.append(cs);
 doc.body.append(card11);
 """
    html=html.replace(marker,addition+marker)
    bridge='const a=e.target.closest("a[href]");if(!a)return;'
    if html.count(bridge)!=1:
        raise ValueError("Bridge de navegação mudou")
    html=html.replace(bridge,bridge+'if(a.id==="mn-comex-card11"){e.preventDefault();parent.postMessage({mnNavigate:"comex"},new URL(document.baseURI).origin);return;}')
    return html

if __name__=="__main__":
    path=Path(sys.argv[1])
    if path.name!="portal-v7.html":
        raise ValueError("Informe portal-v7.html da homologação")
    result=patch(path.read_text(encoding="utf-8"))
    out=Path(sys.argv[2])
    out.parent.mkdir(parents=True,exist_ok=True)
    out.write_text(result,encoding="utf-8")
