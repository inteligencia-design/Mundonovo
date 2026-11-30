"""Homologation-only live API probe, catalog and methanol collector.
Run from repository root: python homologacao/collect_advanced.py
Never alters production datasets; each successful output is written atomically.
"""
import datetime as dt
import html
import json
import re
import sys
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "homologacao" / "data"
OUT.mkdir(parents=True, exist_ok=True)
API = "https://api-comexstat.mdic.gov.br"
CLASSIF = "https://portalunico.siscomex.gov.br/classif/api/publico/nomenclatura/download/json"
METRICS = {"metricKG":"kg", "metricFOB":"fobUsd", "metricFreight":"freightUsd", "metricInsurance":"insuranceUsd", "metricCIF":"cifUsd"}

def get(url, payload=None):
    req = Request(url, data=None if payload is None else json.dumps(payload).encode(),
                  headers={"User-Agent":"MundoComex/1.0", "Accept":"application/json", "Content-Type":"application/json"})
    with urlopen(req, timeout=60) as response:
        return json.load(response)

def mdic(path, payload=None):
    result = get(API + path, payload)
    if result.get("success") is not True:
        raise ValueError(str(result.get("message", "MDIC: resposta inválida")))
    return result["data"]

def save(name, obj):
    p = OUT / name
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    tmp.replace(p)

def catalog():
    obj = get(CLASSIF)
    rows = {}
    for x in obj["Nomenclaturas"]:
        code = re.sub(r"\D", "", x["Codigo"])
        if len(code) != 8:
            continue
        row = {"code":code, "description":html.unescape(re.sub(r"<[^>]*>", "", x["Descricao"])),
               "start":x.get("Data_Inicio"), "end":x.get("Data_Fim")}
        if code in rows and row != rows[code]:
            raise ValueError("NCM duplicado com vigências/descrições distintas: "+code)
        rows[code] = row
    if len(rows) < 5000 or "29051100" not in rows:
        raise ValueError("Catálogo incompleto ou sem metanol")
    save("ncm-catalog.json", {"source":CLASSIF, "scope":"vigente, não histórico",
         "retrieved":dt.datetime.now(dt.timezone.utc).isoformat(), "rows":sorted(rows.values(), key=lambda x:x["code"])})
    return {"count":len(rows),"methanol":rows["29051100"]}

def methanol():
    updated = mdic("/general/dates/updated")
    y,m = int(updated["year"]),int(updated["monthNumber"])
    last = y*12+m-1
    def month(i): return f"{i//12:04d}-{i%12+1:02d}"
    months = [month(i) for i in range(last-59,last+1)]
    flows={}
    for flow in ["import","export"]:
        metrics=list(METRICS) if flow=="import" else ["metricKG","metricFOB"]
        rows=[]
        for year in sorted(set(x[:4] for x in months)):
            window=[x for x in months if x.startswith(year)]
            payload={"flow":flow,"monthDetail":True,"period":{"from":window[0],"to":window[-1]},
                     "filters":[{"filter":"ncm","values":[29051100]}],"details":["country"],"metrics":metrics}
            result=mdic("/general?language=pt",payload)
            seen=set()
            for r in result["list"]:
                key=(f'{int(r["year"]):04d}-{int(r["monthNumber"]):02d}',r["country"])
                if key in seen or key[0] not in window or not key[1]:
                    raise ValueError("Linha inválida ou duplicada: "+str(key))
                seen.add(key)
                out={"month":key[0],"flow":flow,"country":key[1],"product":"Metanol (29051100)","state":None,"via":None,"urf":None}
                for field in METRICS:
                    val=r.get(field)
                    out[{"metricKG":"kg","metricFOB":"fob","metricFreight":"freight","metricInsurance":"insurance","metricCIF":"cif"}[field]]=int(val) if val not in (None,"") else None
                rows.append(out)
        flows[flow]=rows
    if not flows["import"]:
        raise ValueError("Consulta de importação sem registros")
    # Test the dashboard's combined dimensions independently.
    probe={"flow":"import","monthDetail":True,"period":{"from":months[-1],"to":months[-1]},
           "filters":[{"filter":"ncm","values":[29051100]}],"details":["country","ncm","state","via","urf"],
           "metrics":list(METRICS)}
    detail={"status":"pending"}
    try:
        detail_rows=mdic("/general?language=pt",probe)["list"]
        detail={"status":"responded","rows":len(detail_rows),"fields":sorted(detail_rows[0]) if detail_rows else []}
    except Exception as e:
        detail={"status":"failed","error":str(e)}
    save("methanol.json",{"source":API,"officialUpdated":updated["updated"],"firstMonth":months[0],
         "latestMonth":months[-1],"ncm":"29051100","flows":flows,"combinedDimensionsProbe":detail})
    return {"first":months[0],"last":months[-1],"importRows":len(flows["import"]),"exportRows":len(flows["export"]),"combinedDimensionsProbe":detail}

if __name__ == "__main__":
    report={}
    for key, fn in [("catalog",catalog),("methanol",methanol)]:
        try:
            report[key]={"status":"ok",**fn()}
        except Exception as e:
            report[key]={"status":"failed","error":str(e)}
    save("validation-report.json",report)
    print(json.dumps(report,ensure_ascii=False,indent=2))
    sys.exit(0 if all(x["status"]=="ok" for x in report.values()) else 1)
