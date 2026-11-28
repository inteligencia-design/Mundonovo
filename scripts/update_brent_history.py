#!/usr/bin/env python3
"""Coleta spot Brent EIA/FRED DCOILBRENTEU. Falha sem substituir JSON válido."""
import csv
import datetime as dt
import io
import json
import os
import random
import time
import socket
import urllib.error
from pathlib import Path
from urllib.request import Request, urlopen


def get_text(req, attempts=2, timeout=25):
    """Retry transient FRED network failures; never replace a valid snapshot with an error."""
    for attempt in range(attempts):
        try:
            with urlopen(req, timeout=timeout) as resp:
                return resp.read().decode("utf-8-sig")
        except (TimeoutError, socket.timeout, ConnectionError, urllib.error.URLError, urllib.error.HTTPError) as exc:
            # HTTP authentication/bad requests are not transient.
            code = getattr(exc, "code", None)
            if code is not None and code not in (408, 429, 500, 502, 503, 504):
                raise
            if attempt == attempts - 1:
                raise RuntimeError("Fonte indisponível após tentativas") from exc
            wait = min(30, 3 * (2 ** attempt)) + random.uniform(0, 1)
            print(f"Fonte indisponível ({type(exc).__name__}); tentativa {attempt+1}/{attempts}; aguardando {wait:.1f}s", flush=True)
            time.sleep(wait)



ROOT = Path(__file__).resolve().parents[1]
SERIES = "DCOILBRENTEU"
CSV_URL = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=" + SERIES
API_URL = "https://api.stlouisfed.org/fred/series/observations"
now = dt.datetime.now(dt.timezone.utc)
today = now.date()
start = today - dt.timedelta(days=75)
rows = []
key = os.getenv("FRED_API_KEY", "").strip()
from html.parser import HTMLParser
from urllib.parse import urlencode

class EIAParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.cells = []
        self.current = None
    def handle_starttag(self, tag, attrs):
        if tag == "tr": self.cells = []
        if tag in ("td", "th"): self.current = ""
    def handle_data(self, data):
        if self.current is not None: self.current += data
    def handle_endtag(self, tag):
        if tag in ("td", "th") and self.current is not None:
            self.cells.append(self.current.strip())
            self.current = None
        if tag == "tr" and len(self.cells) >= 6:
            try:
                left, right = self.cells[0].split(" to ")
                first = dt.datetime.strptime(left.strip(), "%Y %b-%d").date()
                for i, value in enumerate(self.cells[1:6]):
                    day = first + dt.timedelta(days=i)
                    if start <= day <= today:
                        rows.append({"date": day.isoformat(), "value": value})
            except ValueError:
                pass

def fred():
    if key:
        url = API_URL + "?" + urlencode({"series_id": SERIES, "api_key": key, "file_type": "json", "observation_start": start.isoformat()})
        payload = json.loads(get_text(Request(url, headers={"User-Agent":"TradingGlobal/2.4","Accept":"application/json"})))
        return [{"date":x["date"],"value":x["value"]} for x in payload.get("observations", [])]
    content = get_text(Request(CSV_URL+"&cosd="+start.isoformat(),headers={"User-Agent":"TradingGlobal/2.4","Accept":"text/csv"}))
    return [{"date":r.get("observation_date") or r.get("DATE"),"value":r.get(SERIES)} for r in csv.DictReader(io.StringIO(content))]

source = "U.S. Energy Information Administration (EIA), via FRED"
source_url = "https://fred.stlouisfed.org/series/" + SERIES
try:
    rows = fred()
    if len(rows)<20: raise ValueError("FRED retornou histórico insuficiente")
except Exception as exc:
    print("FRED indisponível; consultando EIA diretamente:", type(exc).__name__, flush=True)
    rows = []
    source_url = "https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?n=PET&s=RBRTE&f=D"
    source = "U.S. Energy Information Administration (EIA), consulta direta"
    parser = EIAParser()
    parser.feed(get_text(Request(source_url,headers={"User-Agent":"Mozilla/5.0","Accept":"text/html"})))
    if len(rows)<20: raise RuntimeError("EIA retornou histórico insuficiente; arquivo anterior preservado")

valid = {}
for row in rows:
    try:
        date = dt.date.fromisoformat(str(row["date"]))
        value = float(row["value"])
        if not (0 < value < 10000 and date <= today):
            continue
        valid[date.isoformat()] = round(value, 4)
    except (TypeError, ValueError, KeyError):
        continue
ordered = [{"date": d, "value": valid[d]} for d in sorted(valid)]
last_three = ordered[-3:]
if len(last_three) < 2:
    raise RuntimeError("Histórico Brent insuficiente; preservando arquivo anterior")
target = today - dt.timedelta(days=30)
candidates = [p for p in ordered if dt.date.fromisoformat(p["date"]) <= target and dt.date.fromisoformat(p["date"]) >= target - dt.timedelta(days=10)]
if not candidates:
    raise RuntimeError("Sem referência Brent de 30 dias; preservando arquivo anterior")
baseline = candidates[-1]
latest = ordered[-1]
delta = round(latest["value"] - baseline["value"], 4)
percent = round((latest["value"] / baseline["value"] - 1) * 100, 4)
output = {
    "series": SERIES,
    "source": source,
    "source_url": source_url,
    "unit": "USD/barril",
    "price_type": "Spot Brent Europe (referência diária; não é futuro ICE)",
    "updated_at_utc": now.isoformat(),
    "latest": latest,
    "baseline_30d": baseline,
    "target_30d": target.isoformat(),
    "change_30d_absolute": delta,
    "change_30d_percent": percent,
    "last_three": last_three,
}
dest = ROOT / "data" / "brent-history.json"
dest.parent.mkdir(parents=True, exist_ok=True)
# Não gravar se não houve nova observação: evita commits a cada 3 horas.
if dest.exists():
    old = json.loads(dest.read_text(encoding="utf-8"))
    if old.get("latest", {}).get("date", "") > latest["date"]:
        raise RuntimeError("Fonte retornou dados anteriores ao histórico existente; preservado")
    if old.get("latest") == latest and old.get("baseline_30d") == baseline and old.get("last_three") == last_three:
        print("Brent sem nova observação; JSON mantido")
        raise SystemExit(0)
dest.write_text(json.dumps(output, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print("Brent atualizado:", latest, "base 30d:", baseline)
