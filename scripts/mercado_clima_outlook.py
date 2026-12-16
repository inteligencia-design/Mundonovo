#!/usr/bin/env python3
"""Cenários climatológicos com as normais públicas da NASA POWER."""
import datetime as dt
import json
import math
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

DATA = Path(__file__).resolve().parents[1] / "data"
MONTHS = ("JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC")
HORIZONS = (30, 60, 90, 120)

def fetch(url):
    with urlopen(Request(url, headers={"User-Agent":"MundoNovoClimate/2.0"}), timeout=60) as response:
        return json.load(response)

def valid(v):
    return isinstance(v,(float,int)) and not isinstance(v,bool) and math.isfinite(v) and v != -999

def soil_normals(region):
    q = urlencode({"parameters":"GWETROOT","community":"AG","latitude":region["lat"],
                   "longitude":region["lon"],"start":1991,"end":2020,"format":"JSON"})
    raw = fetch("https://power.larc.nasa.gov/api/temporal/climatology/point?" + q)
    values = raw["properties"]["parameter"]["GWETROOT"]
    return {m: values[m] for m in MONTHS if valid(values.get(m)) and 0 <= values[m] <= 1}

def summarize(days, start, source):
    out = []
    for horizon in HORIZONS:
        dates = [start + dt.timedelta(days=i) for i in range(1,horizon+1)]
        rows = [days.get(d.isoformat()) for d in dates]
        if any(row is None for row in rows):
            out.append({"days":horizon,"status":"unavailable"})
            continue
        out.append({"days":horizon,"status":source,"rain_mm":round(sum(r[0] for r in rows),1),
                    "temp_c":round(sum(r[1] for r in rows)/horizon,1),
                    "soil":round(sum(r[2] for r in rows)/horizon,3),
                    "end":dates[-1].isoformat()})
    return out

def normals_days(region, soil, start):
    days = {}
    for i in range(1,max(HORIZONS)+1):
        day = start + dt.timedelta(days=i)
        m = MONTHS[day.month-1]
        b = region.get("baseline",{}).get(m,{})
        if valid(b.get("rain")) and valid(b.get("temp")) and valid(soil.get(m)):
            days[day.isoformat()] = (b["rain"],b["temp"],soil[m])
    return days

def main():
    start = dt.datetime.now(dt.timezone.utc).date()
    regions = json.loads((DATA/"mercado-clima.json").read_text(encoding="utf8"))["regions"]
    target = DATA/"mercado-clima-outlook.json"
    try:
        previous = {r["id"]:r for r in json.loads(target.read_text(encoding="utf8"))["regions"]}
    except (OSError,ValueError,KeyError):
        previous = {}
    output = []
    for region in regions:
        old = previous.get(region["id"],{})
        soil = old.get("soil_normals",{})
        if len(soil) != 12:
            try:
                soil = soil_normals(region)
            except Exception as exc:
                print(region["id"], "NASA", type(exc).__name__)
        forecast = summarize(normals_days(region,soil,start),start,"climatology")
        output.append({"id":region["id"],"name":region["name"],"lat":region["lat"],"lon":region["lon"],
                       "crop":region["crop"],"soil_normals":soil,"horizons":forecast})
    payload = {"generated_at":dt.datetime.now(dt.timezone.utc).isoformat(),"start":start.isoformat(),
               "baseline":"NASA POWER 1991–2020","regions":output,
               "source":"NASA POWER climatologia"}
    temp = target.with_suffix(".json.tmp")
    temp.write_text(json.dumps(payload,ensure_ascii=False,indent=2,allow_nan=False)+"\n",encoding="utf8")
    temp.replace(target)

if __name__ == "__main__":
    main()
