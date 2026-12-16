#!/usr/bin/env python3
"""Indicadores de pontos agrícolas representativos via NASA POWER."""
import datetime as dt
import json
import math
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

DATA = Path(__file__).resolve().parents[1] / "data" / "mercado-clima.json"
REGIONS = [
    ("parana", "Paraná · Maringá", -23.42, -51.94, "Soja"),
    ("mato-grosso", "Mato Grosso · Sorriso", -12.55, -55.72, "Soja"),
    ("rs", "Rio Grande do Sul · Passo Fundo", -28.26, -52.41, "Soja"),
    ("iowa", "EUA · Iowa", 42.03, -93.62, "Soja"),
    ("pampa", "Argentina · Rosario", -32.95, -60.65, "Soja"),
    ("pa-tailandia", "Pará · Tailândia", -2.95, -48.95, "Palma"),
    ("pa-tome-acu", "Pará · Tomé-Açu", -2.42, -48.15, "Palma"),
    ("pa-moju", "Pará · Moju", -1.88, -48.77, "Palma"),
    ("pa-acara", "Pará · Acará", -1.95, -48.20, "Palma"),
    ("pa-concordia", "Pará · Concórdia do Pará", -2.32, -48.00, "Palma"),
    ("sabah", "Malásia · Sabah", 5.84, 118.12, "Palma"),
    ("johor", "Malásia · Johor", 1.85, 103.09, "Palma"),
    ("sumatra", "Indonésia · Sumatra", 2.99, 99.06, "Palma"),
]
MONTHS = ("JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC")
BASE = "https://power.larc.nasa.gov/api/temporal/"

def request(endpoint, lat, lon, **params):
    query = urlencode({"community":"AG","latitude":lat,"longitude":lon,"format":"JSON",**params})
    with urlopen(Request(BASE+endpoint+"?"+query, headers={"User-Agent":"MundoNovoClimate/1.0"}), timeout=70) as response:
        return json.load(response)

def valid(value):
    return isinstance(value,(int,float)) and not isinstance(value,bool) and math.isfinite(value) and value != -999

def summarize(days, baseline):
    if len(days) < 20:
        raise ValueError("Cobertura inferior a 20 dias")
    rain = sum(d["rain"] for d in days)
    expected = sum(baseline[MONTHS[dt.date.fromisoformat(d["date"]).month-1]]["rain"] for d in days)
    temp = sum(d["temp"] for d in days)/len(days)
    normal = sum(baseline[MONTHS[dt.date.fromisoformat(d["date"]).month-1]]["temp"] for d in days)/len(days)
    soil = [d["soil"] for d in days if d["soil"] is not None]
    maxima = [d["max"] for d in days if d.get("max") is not None]
    minima = [d["min"] for d in days if d.get("min") is not None]
    solar = [d["solar"] for d in days if d.get("solar") is not None]
    dry = longest = 0
    previous = None
    for day in days:
        date = dt.date.fromisoformat(day["date"])
        dry = dry + 1 if day["rain"] < 1 and previous == date-dt.timedelta(days=1) else int(day["rain"] < 1)
        longest = max(longest,dry)
        previous = date
    return {"rain_mm":round(rain,1),"expected_rain_mm":round(expected,1),
            "rain_anomaly_pct":round(100*(rain/expected-1),1) if expected>0 else None,
            "temp_c":round(temp,1),"temp_anomaly_c":round(temp-normal,1),
            "soil_fraction":round(sum(soil)/len(soil),3) if soil else None,
            "days":len(days),"dry_streak":longest,"rain_last_7":round(sum(d["rain"] for d in days[-7:]),1),
            "max_c":round(max(maxima),1) if maxima else None,"min_c":round(min(minima),1) if minima else None,
            "solar_mean":round(sum(solar)/len(solar),1) if solar else None}

def main():
    today = dt.datetime.now(dt.timezone.utc).date()
    end = today-dt.timedelta(days=5)
    start = end-dt.timedelta(days=29)
    try:
        old = {r["id"]:r for r in json.loads(DATA.read_text(encoding="utf8"))["regions"]}
    except (OSError,ValueError,KeyError):
        old = {}
    regions = []
    for key,name,lat,lon,crop in REGIONS:
        previous = old.get(key,{})
        try:
            baseline = previous.get("baseline")
            if not baseline:
                clim = request("climatology/point",lat,lon,parameters="PRECTOTCORR,T2M",start=1991,end=2020)
                p = clim["properties"]["parameter"]
                baseline = {m:{"rain":p["PRECTOTCORR"][m],"temp":p["T2M"][m]} for m in MONTHS}
                if not all(valid(v) for m in baseline.values() for v in m.values()):
                    raise ValueError("Climatologia incompleta")
            raw = request("daily/point",lat,lon,parameters="PRECTOTCORR,T2M,T2M_MIN,T2M_MAX,GWETROOT,ALLSKY_SFC_SW_DWN",
                          start=start.strftime("%Y%m%d"),end=end.strftime("%Y%m%d"),**{"time-standard":"UTC"})
            p = raw["properties"]["parameter"]
            days = []
            for date in sorted(p["PRECTOTCORR"]):
                rain, temp = p["PRECTOTCORR"][date],p["T2M"].get(date)
                soil = p.get("GWETROOT",{}).get(date)
                if valid(rain) and rain>=0 and valid(temp):
                    def optional(key):
                        value = p.get(key,{}).get(date)
                        return value if valid(value) else None
                    days.append({"date":dt.datetime.strptime(date,"%Y%m%d").date().isoformat(),
                                 "rain":rain,"temp":temp,"soil":soil if valid(soil) and 0<=soil<=1 else None,
                                 "min":optional("T2M_MIN"),"max":optional("T2M_MAX"),
                                 "solar":optional("ALLSKY_SFC_SW_DWN")})
            days = [d for d in days if start.isoformat()<=d["date"]<=end.isoformat()]
            stats = summarize(days,baseline)
            regions.append({"id":key,"name":name,"lat":lat,"lon":lon,"crop":crop,"baseline":baseline,
                            "history":days,"stats":stats,"last_date":days[-1]["date"],"status":"ok"})
        except Exception as exc:
            print(key,type(exc).__name__)
            regions.append({**previous,"id":key,"name":name,"lat":lat,"lon":lon,"crop":crop,
                            "status":"cached" if previous.get("history") else "unavailable"})
    payload = {"generated_at":dt.datetime.now(dt.timezone.utc).isoformat(),"source":"NASA POWER",
               "source_url":"https://power.larc.nasa.gov/docs/services/api/temporal/daily/",
               "baseline_period":"1991–2020","regions":regions}
    temp = DATA.with_suffix(".json.tmp")
    temp.write_text(json.dumps(payload,ensure_ascii=False,indent=2)+"\n",encoding="utf8")
    temp.replace(DATA)
    print("Clima:",sum(r["status"]=="ok" for r in regions),"/",len(regions),"pontos atualizados")

if __name__=="__main__":
    main()
