import csv, io, json, math, pathlib, datetime, urllib.request
P=pathlib.Path("data/world-inflation.json")
old=json.loads(P.read_text()) if P.exists() else {}
out=dict(old)
start=str(datetime.date.today().replace(day=1)-datetime.timedelta(days=550))[:7]
codes="USA+CHN+IDN+IND+JPN+DEU+FRA+GBR+ARG+EA20"
def fetch(url,accept):
    req=urllib.request.Request(url,headers={"Accept":accept,"User-Agent":"MundoNovo-Inflation/1.0"})
    with urllib.request.urlopen(req,timeout=35) as r: return r.read().decode("utf-8-sig")
def save(code,rows,source):
    rows=sorted({x["date"]:x for x in rows if math.isfinite(x["value"])}.values(),key=lambda x:x["date"])[-12:]
    if len(rows)<2: return
    if code in old and rows[-1]["date"]<old[code]["history"][-1]["date"]: return
    out[code]={"source":source,"history":rows}
for flow,key,source in [
 ("DSD_PRICES@DF_PRICES_ALL"," .M.N.CPI.PA._T.N.GY".strip(),"OCDE · CPI nacional 12m"),
 ("DSD_G20_PRICES@DF_G20_PRICES",".M...PA...","OCDE · CPI/HICP 12m")]:
    try:
        url="https://sdmx.oecd.org/public/rest/data/OECD.SDD.TPS,"+flow+",/"+codes+key+"?startPeriod="+start+"&dimensionAtObservation=AllDimensions"
        groups={}
        for r in csv.DictReader(io.StringIO(fetch(url,"text/csv"))):
            if r.get("FREQ")!="M" or r.get("UNIT_MEASURE")!="PA" or r.get("TRANSFORMATION")!="GY" or r.get("EXPENDITURE")!="_T" or r.get("ADJUSTMENT")!="N": continue
            if r.get("MEASURE") not in ("CPI","HICP"): continue
            c=r["REF_AREA"]
            if c=="EA20" and r["MEASURE"]!="HICP": continue
            if c!="EA20" and r["MEASURE"]!="CPI": continue
            try: groups.setdefault(c,[]).append({"date":r["TIME_PERIOD"],"value":float(r["OBS_VALUE"])})
            except (ValueError,TypeError): pass
        for c,rows in groups.items():
            if len({r["date"] for r in rows})==len(rows): save(c,rows,source)
    except Exception as e: print(flow,e)
try:
    rows=json.loads(fetch("https://api.bcb.gov.br/dados/serie/bcdata.sgs.13522/dados/ultimos/12?formato=json","application/json"))
    save("BRA",[{"date":datetime.datetime.strptime(r["data"],"%d/%m/%Y").strftime("%Y-%m"),"value":float(r["valor"])} for r in rows],"BCB/IBGE · IPCA 12m")
except Exception as e: print("BRA",e)
try:
    rows=csv.DictReader(io.StringIO(fetch("https://storage.dosm.gov.my/cpi/cpi_2d_inflation.csv","text/csv")))
    save("MYS",[{"date":r["date"][:7],"value":float(r["inflation_yoy"])} for r in rows if r.get("inflation_yoy") and r.get("division","overall")=="overall"],"DOSM · CPI 12m")
except Exception as e: print("MYS",e)
try:
    import urllib.parse
    params={"lang":"en","freq":"M","unit":"RCH_A","geo":"EA21","coicop18":"TOTAL","sinceTimePeriod":start}
    url="https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/prc_hicp_minr?"+urllib.parse.urlencode(params)
    d=json.loads(fetch(url,"application/json"))
    if any(n!=1 for k,n in zip(d["id"],d["size"]) if k!="time"): raise ValueError("Dimensões ambíguas")
    times=d["dimension"]["time"]["category"]["index"]
    values=d["value"]
    statuses=d.get("status",{})
    rows=[{"date":t,"value":float(values[str(i)])} for t,i in times.items() if str(i) in values and "p" not in statuses.get(str(i),"") and "e" not in statuses.get(str(i),"")]
    save("EA20",rows,"Eurostat · HICP 12m · EA21")
except Exception as e: print("Eurostat",e)
if not out: raise SystemExit("Nenhuma série válida")
P.parent.mkdir(exist_ok=True)
P.write_text(json.dumps(out,ensure_ascii=False,indent=2)+"\n")
print("Cobertura:",sorted(out))
