"""Collect rolling Brazilian import statistics for Mundo Comex."""
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date
import json
from pathlib import Path
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

BASE = "https://api-comexstat.mdic.gov.br"
OUTPUT = Path(__file__).resolve().parents[1] / "data" / "mundo-comex.json"
PRODUCTS = {
    "palma": ("Óleo de palma e frações", "heading", [1511]),
    "palmiste": ("Óleo de palmiste e frações (NCMs selecionados)", "ncm", [15132110, 15132910, 15132919]),
}
METRICS = {
    "metricKG": "kg", "metricFOB": "fobUsd", "metricFreight": "freightUsd",
    "metricInsurance": "insuranceUsd", "metricCIF": "cifUsd",
}


def request(path, payload=None):
    body = None if payload is None else json.dumps(payload).encode()
    query = Request(BASE + path, data=body, headers={
        "Accept": "application/json", "Content-Type": "application/json",
    })
    for attempt in range(3):
        try:
            with urlopen(query, timeout=45) as result:
                response = json.load(result)
            if response.get("success") is not True:
                raise ValueError(f"Comex Stat retornou erro: {response.get('message')}")
            return response["data"]
        except (URLError, TimeoutError, json.JSONDecodeError) as error:
            if attempt == 2 or isinstance(error, HTTPError) and error.code < 500 and error.code != 429:
                raise
            time.sleep(2 ** attempt)


def month_key(year, month):
    return date(int(year), int(month), 1).isoformat()[:7]


def periods(latest):
    year, month = map(int, latest.split("-"))
    months = [f"{index // 12:04d}-{index % 12 + 1:02d}"
              for index in range(year * 12 + month - 24, year * 12 + month)]
    return months, [(group[0], group[-1]) for y in dict.fromkeys(m[:4] for m in months)
                    if (group := [m for m in months if m.startswith(y)])]


def totals(rows):
    result = {key: sum(row[key] for row in rows) for key in METRICS.values()}
    kg = result["kg"]
    result["fobUsdPerKg"] = round(result["fobUsd"] / kg, 6) if kg else None
    result["cifUsdPerKg"] = round(result["cifUsd"] / kg, 6) if kg else None
    return result


def collect_product(product, months, windows):
    label, dimension, codes = product
    by_month = defaultdict(list)
    for start, end in windows:
        data = request("/general?language=pt", {
            "flow": "import", "monthDetail": True,
            "period": {"from": start, "to": end},
            "filters": [{"filter": dimension, "values": codes}],
            "details": ["country"], "metrics": list(METRICS),
        })
        seen = set()
        for row in data["list"]:
            month = month_key(row["year"], row["monthNumber"])
            country = row["country"]
            key = (month, country)
            if not start <= month <= end or not country or key in seen:
                raise ValueError(f"Linha inesperada ou duplicada: {key}")
            seen.add(key)
            by_month[month].append({"country": country, **{
                field: int(row[metric]) for metric, field in METRICS.items()
            }})
    if not by_month:
        raise ValueError(f"Consulta sem dados para {label}")
    return {
        "label": label, "filter": dimension, "codes": codes,
        "months": [{
            "month": month, **totals(by_month[month]),
            "origins": [dict(country=row["country"], **totals([row])) for row in
                        sorted(by_month[month], key=lambda row: (-row["kg"], row["country"]))],
        } for month in months],
    }


def main():
    release = request("/general/dates/updated")
    latest = month_key(release["year"], release["monthNumber"])
    official_update = date.fromisoformat(release["updated"]).isoformat()
    if OUTPUT.exists():
        existing = json.loads(OUTPUT.read_text())
        if (existing.get("latestMonth"), existing.get("officialUpdated")) == (latest, official_update):
            print(f"Comex Stat já atualizado: {latest} ({official_update}).")
            return
    months, windows = periods(latest)
    with ThreadPoolExecutor(max_workers=2) as executor:
        tasks = {key: executor.submit(collect_product, product, months, windows)
                 for key, product in PRODUCTS.items()}
        products = {key: task.result() for key, task in tasks.items()}
    dataset = {
        "schemaVersion": 1, "source": "Comex Stat / MDIC",
        "sourceUrl": BASE + "/docs", "flow": "import", "firstMonth": months[0],
        "latestMonth": latest, "officialUpdated": official_update, "products": products,
    }
    temporary = OUTPUT.with_suffix(".tmp")
    temporary.write_text(json.dumps(dataset, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    temporary.replace(OUTPUT)
    print(f"Mundo Comex: {len(products)} recortes, {len(months)} meses até {latest}.")


if __name__ == "__main__":
    main()
