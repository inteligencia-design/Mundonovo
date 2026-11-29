"""Coleta seletiva de dados institucionais, sem chaves pagas.
Traduções de rótulos são nossas, não oficiais. Não implica endosso."""
import csv, datetime as dt, io, json, math, pathlib, re, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor
P=pathlib.Path("data/global-economic-indicators.json")
old=json.loads(P.read_text()) if P.exists() else {"series":{}}
series=old.get("series",{}).copy()
today=dt.date.today()
start=(today-dt.timedelta(days=800)).strftime("%Y-%m")
def get(url,accept="application/json"):
    with urllib.request.urlopen(urllib.request.Request(url,headers={"Accept":accept,"User-Agent":"MundoNovoEconomicResearch/1.0"}),timeout=45) as r:
        return r.read().decode("utf-8-sig")
def csvrows(url,accept="text/csv"):
    return list(csv.DictReader(io.StringIO(get(url,accept))))
def pack(key,label,source,url,unit,freq,rows,extra=None):
    p={}
    for date,val in rows:
        try:
            val=float(val)
            if not math.isfinite(val) or not re.fullmatch(r"\d{4}(?:-\d{2}(?:-\d{2})?)?",date): continue
            if date>today.isoformat(): continue
            if date in p and p[date]!=val: raise RuntimeError("Observações conflitantes "+key)
            p[date]=val
        except (TypeError,ValueError): continue
    if not p: raise ValueError("Sem observações "+key)
    history=[{"date":d,"value":p[d]} for d in sorted(p)][-24:]
    return key,{"label":label,"source":source,"source_url":url,"unit":unit,"frequency":freq,"history":history,**(extra or {})}
countries={"BR":"Brasil","US":"EUA","XM":"Zona do Euro","CN":"China","MY":"Malásia","ID":"Indonésia","IN":"Índia","JP":"Japão","GB":"Reino Unido"}
def bis():
    url="https://stats.bis.org/api/v1/data/WS_CBPOL/M."+"+".join(countries)+"?startPeriod="+start
    rows=csvrows(url,"application/vnd.sdmx.data+csv;version=1.0.0")
    out=[]
    for c,name in countries.items():
        p=[(r["TIME_PERIOD"],r["OBS_VALUE"]) for r in rows if r.get("REF_AREA",r.get("BORROWERS_CTY"))==c and r.get("FREQ")=="M"]
        if p: out.append(pack("rate_"+c,"Taxa básica · "+name,"BIS","https://data.bis.org/topics/CBPOL","% a.a.","mensal",p,{"note":"Taxa no encerramento do mês; rótulo traduzido pela Mundo Novo, não tradução oficial do BIS."}))
    return out
def oecd():
    url="https://sdmx.oecd.org/public/rest/data/OECD.SDD.STES,DSD_STES@DF_CLI,4.1/.M.LI+BCICP+CCICP...AA...H?startPeriod="+start+"&dimensionAtObservation=AllDimensions&format=csvfile"
    rows=csvrows(url)
    wanted={"BRA":"Brasil","USA":"EUA","CHN":"China","IND":"Índia","JPN":"Japão","DEU":"Alemanha","GBR":"Reino Unido","FRA":"França","OECD":"OCDE"}
    measures={"LI":"Indicador antecedente","BCICP":"Confiança empresarial","CCICP":"Confiança do consumidor"}
    out=[]
    for c,name in wanted.items():
        for m,label in measures.items():
            group=[r for r in rows if r.get("REF_AREA")==c and r.get("MEASURE")==m and r.get("FREQ")=="M"]
            if not group: continue
            # Não mistura dimensões ou variantes metodológicas
            dims={tuple((k,v) for k,v in sorted(r.items()) if k not in {"TIME_PERIOD","OBS_VALUE","OBS_STATUS","DECIMALS","UNIT_MULT","BASE_PER","CONF_STATUS","OBS_CONF","OBS_PRE_BREAK","OBS_COM","TIME_FORMAT"}) for r in group}
            if len(dims)!=1: continue
            out.append(pack("oecd_"+m+"_"+c,label+" · "+name,"OCDE","https://www.oecd.org/en/data/indicators/composite-leading-indicator-cli.html","índice","mensal",[(r["TIME_PERIOD"],r["OBS_VALUE"]) for r in group],{"note":"Indicador padronizado; não é previsão numérica de PIB."}))
    return out
def worldbank(ind,label,unit):
    cs="BRA;USA;CHN;MYS;IDN;IND;JPN;WLD"
    url="https://api.worldbank.org/v2/country/"+cs+"/indicator/"+ind+"?format=json&date="+str(today.year-8)+":"+str(today.year)+"&per_page=200"
    data=get(url); rows=json.loads(data)[1]
    out=[]
    for c in cs.split(";"):
        group=[r for r in rows if r.get("countryiso3code")==c and r.get("value") is not None]
        if group: out.append(pack("wb_"+ind+"_"+c,label+" · "+group[0]["country"]["value"],"Banco Mundial · WDI","https://data.worldbank.org/indicator/"+ind,unit,"anual",[(r["date"],r["value"]) for r in group]))
    return out
def focus(ind,unit):
    year=today.year+1
    q=urllib.parse.urlencode({"$filter":f"Indicador eq '{ind}' and DataReferencia eq '{year}' and baseCalculo eq 0","$orderby":"Data desc","$top":300,"$format":"json","$select":"Data,Mediana"},
                             quote_via=urllib.parse.quote, safe="$,")
    url="https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata/ExpectativasMercadoAnuais?"+q
    rows=json.loads(get(url))["value"]
    # Última observação disponível de cada mês, não média mensal
    p={}
    for r in sorted(rows,key=lambda r:r["Data"]):
        if r["Mediana"] is not None:p[r["Data"][:7]]=r["Mediana"]
    return [pack("focus_"+ind+"_"+str(year),"Focus · "+ind+" "+str(year),"BCB · expectativas de mercado","https://dadosabertos.bcb.gov.br/dataset/expectativas-mercado",unit,"mensal",list(p.items()),{"note":"Mediana das expectativas para "+str(year)+" na última coleta disponível do mês. Projeção, não valor observado.","license":"ODbL"})]
def bcb(code,label,unit):
    first_month = (today.replace(day=1) - dt.timedelta(days=800)).replace(day=1)
    query = urllib.parse.urlencode({"formato": "json", "dataInicial": first_month.strftime("%d/%m/%Y"),
                                    "dataFinal": today.strftime("%d/%m/%Y")}, safe="/")
    url = f"https://api.bcb.gov.br/dados/serie/bcdata.sgs.{code}/dados?{query}"
    rows=json.loads(get(url))
    return [pack("bcb_"+str(code),label,"BCB · SGS",f"https://dadosabertos.bcb.gov.br/dataset/{code}",unit,"mensal",[(dt.datetime.strptime(r["data"],"%d/%m/%Y").strftime("%Y-%m"),r["valor"]) for r in rows])]
jobs={"BIS":bis,"OCDE":oecd,
 "WB PIB":lambda:worldbank("NY.GDP.MKTP.KD.ZG","Crescimento real do PIB","%"),
 "WB comércio":lambda:worldbank("NE.IMP.GNFS.KD.ZG","Crescimento real das importações","%"),
 "WB indústria":lambda:worldbank("NV.IND.MANF.KD.ZG","Crescimento real da manufatura","%"),
 "Focus câmbio":lambda:focus("Câmbio","BRL/USD"),
 "Focus Selic":lambda:focus("Selic","% a.a."),
 "Focus PIB":lambda:focus("PIB Total","%"),
 "Focus IPCA":lambda:focus("IPCA","%"),
 "BCB Selic":lambda:bcb(4189,"Selic acumulada no mês anualizada","% a.a."),
 "BCB IBC-Br":lambda:bcb(24364,"IBC-Br com ajuste sazonal","índice")}
status={}
with ThreadPoolExecutor(max_workers=3) as pool:
    futures={name:pool.submit(fn) for name,fn in jobs.items()}
    for name,f in futures.items():
        try:
            result=f.result()
            if not result: raise ValueError("Sem séries válidas")
            for k,v in result:
                if k not in series or v["history"][-1]["date"]>=series[k]["history"][-1]["date"]:series[k]=v
            status[name]={"state":"ok","series":len(result)}
        except Exception as e:
            status[name]={"state":"error","detail":str(e)[:200]}
            print(name,e)
if not series: raise SystemExit("Nenhuma série válida")
out={"schema_version":1,"checked_at":dt.datetime.now(dt.timezone.utc).isoformat(),"series":series,"collectors":status,"attribution":"Fontes originais por série; rótulos e análises próprias, sem endosso institucional."}
P.parent.mkdir(exist_ok=True)
tmp=P.with_suffix(".tmp")
tmp.write_text(json.dumps(out,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
tmp.replace(P)
print(json.dumps(status,ensure_ascii=False))
