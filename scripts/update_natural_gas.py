import csv,datetime as dt,io,json,math,time,re
from pathlib import Path
from urllib.request import urlopen,Request
from html.parser import HTMLParser
end=dt.datetime.now(dt.timezone.utc).date()
start=end-dt.timedelta(days=400)
fred=f"https://fred.stlouisfed.org/graph/fredgraph.csv?id=DHHNGSP&cosd={start}&coed={end}"
eia="https://www.eia.gov/dnav/ng/hist/rngwhhdD.htm"
def fetch(url):
    with urlopen(Request(url,headers={"User-Agent":"Mozilla/5.0"}),timeout=30) as r:
        return r.read().decode("utf-8-sig")
class Parser(HTMLParser):
    def __init__(self):
        super().__init__(); self.cells=[]; self.current=None; self.rows=[]
    def handle_starttag(self,tag,attrs):
        if tag=="tr": self.cells=[]
        if tag in ("td","th"): self.current=""
    def handle_data(self,data):
        if self.current is not None: self.current+=data
    def handle_endtag(self,tag):
        if tag in ("td","th") and self.current is not None:
            self.cells.append(self.current.strip()); self.current=None
        if tag=="tr" and len(self.cells)>=6:
            try:
                first=dt.datetime.strptime(re.split(r"\s+to\s+",self.cells[0])[0].strip(),"%Y %b-%d").date()
                for i,v in enumerate(self.cells[1:6]):
                    self.rows.append((first+dt.timedelta(days=i),v))
            except ValueError: pass
def collect(url):
    raw=fetch(url)
    if url==eia:
        p=Parser(); p.feed(raw); pairs=p.rows
    else:
        pairs=[]
        for r in csv.DictReader(io.StringIO(raw)):
            try: pairs.append((dt.date.fromisoformat(r.get("observation_date") or r["DATE"]),r["DHHNGSP"]))
            except (ValueError,KeyError,TypeError): continue
    valid={}
    for date,v in pairs:
        try:
            value=float(v)
            if math.isfinite(value) and start<=date<=end: valid[str(date)]=value
        except (ValueError,TypeError): continue
    rows=[{"date":d,"value":valid[d]} for d in sorted(valid)]
    if len(rows)<180 or (end-dt.date.fromisoformat(rows[-1]["date"])).days>15 or (dt.date.fromisoformat(rows[0]["date"])-start).days>15:
        raise ValueError("Histórico insuficiente ou desatualizado")
    return rows
dest=Path("data/natural-gas-history.json")
for url in (eia,fred,eia,fred):
    try:
        rows=collect(url)
        if dest.exists():
            old=json.loads(dest.read_text())["history"]
            if old[-1]["date"]>rows[-1]["date"]: raise ValueError("Fonte anterior ao histórico")
        break
    except Exception as exc:
        print(f"Falha {url}: {exc}",flush=True); time.sleep(3)
else:
    raise RuntimeError("Fontes indisponíveis; histórico anterior preservado")
dest.parent.mkdir(parents=True,exist_ok=True)
dest.write_text(json.dumps({"source":"EIA direta" if url==eia else "EIA via FRED DHHNGSP","source_url":url,"unit":"USD/MMBtu","history":rows},indent=2)+"\n")
print(f"Henry Hub: {len(rows)} observações; última {rows[-1]}",flush=True)
