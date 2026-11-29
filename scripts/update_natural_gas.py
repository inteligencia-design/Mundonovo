import csv,datetime as dt,io,json,math,time
from pathlib import Path
from urllib.request import urlopen,Request
end=dt.date.today()
start=end-dt.timedelta(days=400)
url=f"https://fred.stlouisfed.org/graph/fredgraph.csv?id=DHHNGSP&cosd={start}&coed={end}"
for attempt in range(3):
    try:
        with urlopen(Request(url,headers={"User-Agent":"MundoNovo market data"}),timeout=45) as r:
            raw=r.read().decode("utf-8-sig")
        rows=[]
        for row in csv.DictReader(io.StringIO(raw)):
            try:
                date=dt.date.fromisoformat(row.get("observation_date") or row["DATE"])
                value=float(row["DHHNGSP"])
                if math.isfinite(value) and start<=date<=end: rows.append({"date":str(date),"value":value})
            except (ValueError,KeyError,TypeError): continue
        rows=sorted({r["date"]:r for r in rows}.values(),key=lambda r:r["date"])
        if len(rows)<180 or (end-dt.date.fromisoformat(rows[-1]["date"])).days>15: raise ValueError("Série incompleta ou desatualizada")
        break
    except Exception:
        if attempt==2: raise
        time.sleep(5*(attempt+1))
p=Path("data/natural-gas-history.json")
p.write_text(json.dumps({"source":"EIA via FRED DHHNGSP","unit":"USD/MMBtu","history":rows},indent=2)+"\n")
