import os,json,urllib.request,urllib.parse,time,math
from datetime import datetime,timezone
from pathlib import Path
key=os.environ.get("FINNHUB_API_KEY")
if not key: raise SystemExit("Configure FINNHUB_API_KEY with public display rights before running.")
commodity="ADM BG CTVA MOS CF NTR DE XOM CVX COP SLB VLO MPC PSX FCX NEM BHP RIO VALE"
general="AAPL MSFT NVDA AMZN GOOGL META TSLA AVGO JPM BAC WMT COST KO PEP MCD DIS UNH JNJ CAT BA GE IBM ORCL NFLX AMD INTC"
nasdaq=set("AAPL MSFT NVDA AMZN GOOGL META TSLA AVGO COST PEP NFLX AMD INTC".split())
extra_nyse="ABBV ABT ACN AIG ALL AMT AXP BAX BDX BK BLK BMY BSX C CB CCI CL CMG COF CRM CVS D DHR DUK EMR EOG F FDX GD GM GS HD HON ICE ITW KMB LLY LMT LOW MA MDT MET MMM MO MRK MS NEE NKE O PFE PG PGR PM PNC RTX SBUX SCHW SO SPG SYK T TGT TJX TRV UNP UPS USB V VZ WFC WM XEL"
extra_nasdaq="ADBE ADI ADP AMAT AMGN ARM ASML AZN BIIB BKNG CDNS CHTR CMCSA CSCO CSX DASH DDOG DXCM EA GILD GOOG INTU ISRG KLAC LRCX MAR MCHP MDLZ MELI MNST MRVL MU NXPI ODFL PANW PAYX PCAR QCOM REGN ROST SIRI SNPS TEAM TMUS TXN VRTX WDAY ZS"
# Explicit exchange overrides for symbols listed on Nasdaq.
nasdaq.update(extra_nasdaq.split())
nasdaq.update("SBUX HON XEL".split())
general+=" "+extra_nyse+" "+extra_nasdaq
rows={}
failed=[]
for symbol in dict.fromkeys((commodity+" "+general).split()):
    try:
        url="https://finnhub.io/api/v1/quote?"+urllib.parse.urlencode({"symbol":symbol,"token":key})
        with urllib.request.urlopen(url,timeout=20) as response: q=json.load(response)
        p,pc,t=float(q["c"]),float(q["pc"]),int(q["t"])
        if min(p,pc,t)<=0 or not all(map(math.isfinite,[p,pc])): raise ValueError()
        rows[symbol]={"name":symbol,"tv":("NASDAQ:" if symbol in nasdaq else "NYSE:")+symbol,"price":p,"change":100*(p/pc-1),"timestamp":t}
    except Exception:
        failed.append(symbol)
    time.sleep(1.2)
if len(rows)<45: raise SystemExit("Insufficient quote coverage; keeping previous snapshot.")
latest=max(r["timestamp"] for r in rows.values())
if time.time()-latest>7*86400: raise SystemExit("Stale quotes")
rows={k:r for k,r in rows.items() if latest-r["timestamp"]<=36*3600}
if len(rows)<45: raise SystemExit("Insufficient consistent quote coverage")
out={"updated_at":datetime.now(timezone.utc).isoformat(),"source":"Finnhub / TradingView (gráficos)","coverage":str(len(rows))+" ações com cotação válida; últimos preços disponíveis, não ranking mundial"}
for label,universe in [("commodity",commodity),("general",commodity+" "+general)]:
    rr=[rows[x] for x in dict.fromkeys(universe.split()) if x in rows]
    out[label+"-down"]=sorted((x for x in rr if x["change"]<0),key=lambda x:x["change"])[:3]
    out[label+"-up"]=sorted((x for x in rr if x["change"]>0),key=lambda x:-x["change"])[:3]
p=Path("data/market-movers.json");p.parent.mkdir(exist_ok=True);p.write_text(json.dumps(out,ensure_ascii=False,indent=2)+"\n")
