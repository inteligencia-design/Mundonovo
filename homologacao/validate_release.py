"""Non-invasive homologation checks and package generation."""
import csv, io, json, re, subprocess, sys, urllib.request, urllib.error, datetime as dt
from pathlib import Path
from collections import defaultdict
from decimal import Decimal

ROOT=Path(__file__).resolve().parents[1]
DATA=ROOT/"homologacao"/"data"
DATA.mkdir(parents=True,exist_ok=True)
PORTAL="https://hdsjwbgnlfqgnlidthrc.supabase.co/functions/v1/portal-v7"
ANP="https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/arquivos/arquivos-producao-de-biocombustiveis/producao-biodiesel-m3-2024-2026.csv/%40%40download/file"
SHELL="https://raw.githubusercontent.com/inteligencia-design/mundonovo-v7-homologacao/main/portal-v7.html"
def fetch(url,headers=None,body=None):
    return urllib.request.urlopen(urllib.request.Request(url,data=body,headers=headers or {"User-Agent":"MundoComex/1.0"}),timeout=60)
def denied(token=None):
    headers={"Content-Type":"application/json","Origin":"https://inteligencia-design.github.io"}
    if token is not None: headers["Authorization"]="Bearer "+token
    try:
        with fetch(PORTAL,headers,json.dumps({"action":"validate"}).encode()) as r:
            return r.status
    except urllib.error.HTTPError as e:
        return e.code
def collect_anp():
    with fetch(ANP) as r: data=r.read(2_000_000)
    try: content=data.decode("utf-8-sig")
    except UnicodeDecodeError: content=data.decode("latin-1")
    months={m.lower():i for i,m in enumerate(["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"],1)}
    rows={}
    for r in csv.DictReader(io.StringIO(content),delimiter=";"):
        y=int(r["ANO"]);m=months[r["MÊS"].strip().lower()]
        region=r["GRANDE REGIÃO"].strip();p=r["PRODUÇÃO"].strip()
        if not p or p in ("-","..."): continue
        v=Decimal(p.replace(".","").replace(",","."))
        k=(f"{y:04d}-{m:02d}",region)
        if k in rows or v<0: raise ValueError("Linha ANP duplicada ou inválida")
        rows[k]=float(v)
    groups=defaultdict(list)
    for (m,region),v in rows.items():groups[m].append({"region":region,"m3":v})
    result=[{"month":m,"publishedM3":sum(x["m3"] for x in r),"regions":r,"regionCount":len(r)} for m,r in sorted(groups.items())]
    if len(result)<12:raise ValueError("Série ANP incompleta")
    output={"source":"ANP — Produção de biocombustíveis","sourceUrl":ANP,"retrieved":dt.datetime.now(dt.timezone.utc).isoformat(),"unit":"m³","months":result}
    (DATA/"biodiesel-anp.json").write_text(json.dumps(output,ensure_ascii=False),encoding="utf-8")
    return {"months":len(result),"latest":result[-1]["month"],"latestPublishedM3":result[-1]["publishedM3"],"regions":result[-1]["regionCount"]}
def node_check(html):
    scripts=re.findall(r"<script(?:\\s[^>]*)?>([\\s\\S]*?)</script>",html)
    # Source uses inline JavaScript only.
    if not scripts:
        scripts=re.findall(r"<script>(.*?)</script>",html,flags=re.S)
    if not scripts: raise ValueError("Sem scripts")
    for script in scripts:
        subprocess.run(["node","--check","-"],input=script,text=True,check=True)
def main():
    report={}
    try:
        statuses={"missing":denied(),"invalid":denied("A"*43)}
        report["auth"]={"status":"ok" if all(x in (401,403) for x in statuses.values()) else "failed","http":statuses,"validSession":"requires real user test"}
    except Exception as e:report["auth"]={"status":"failed","error":str(e)}
    try:report["anp"]={"status":"ok",**collect_anp()}
    except Exception as e:report["anp"]={"status":"failed","error":str(e)}
    package=ROOT/"homologacao"/"package"
    try:
        subprocess.run([sys.executable,str(ROOT/"homologacao/package_portal.py"),str(package)],check=True)
        with fetch(SHELL) as r:html=r.read().decode("utf-8")
        from patch_portal import patch
        patched=patch(html)
        (package/"portal-v7.html").write_text(patched,encoding="utf-8")
        node_check(patched)
        node_check((package/"homologacao/mundo-comex.html").read_text(encoding="utf-8"))
        report["package"]={"status":"ok","note":"Package generated only; no deployment"}
    except Exception as e:report["package"]={"status":"failed","error":str(e)}
    (DATA/"release-report.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
    print(json.dumps(report,ensure_ascii=False,indent=2))
    return 0 if all(v["status"]=="ok" for v in report.values()) else 1
if __name__=="__main__":sys.exit(main())
