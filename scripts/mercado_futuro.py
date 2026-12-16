#!/usr/bin/env python3
"""Previsões auditáveis de referência. Somente dados disponíveis no corte."""
import bisect
import csv
import datetime as dt
import io
import json
import math
import os
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
UTC = dt.timezone.utc
HORIZONS = (30, 60, 90, 120, 180)

SPECS = [
    ("usd-brl", "Dólar / real", "usd-brl-open-history.json", "BRL/USD", "daily", "history"),
    ("usd-myr", "Dólar / ringgit", "usd-myr-open-history.json", "MYR/USD", "daily", "history"),
    ("fcpo", "Palma · FCPO", "cpo-history.json", "MYR/t", "daily", "observations"),
    ("brent", "Brent · spot", "brent-open-history.json", "USD/barril", "daily", "history"),
    ("wti", "WTI · spot", "wti-open-history.json", "USD/barril", "daily", "history"),
    ("soja-maringa", "Soja · Maringá", "soy-maringa-history.json", "BRL/saca 60 kg", "monthly", "history"),
    ("soja-usda", "Soja · USDA (tipo a validar)", "usda-soybeans.json", "US$/bushel · cotação a validar", "daily", "history"),
    ("oleo-soja", "Óleo de soja · USDA", "usda-soybean-oil.json", "centavos USD/lb", "weekly", "history"),
]

def fetch_text(url):
    with urlopen(Request(url, headers={"User-Agent": "MundoNovoForecast/1.0"}), timeout=35) as response:
        return response.read().decode("utf-8-sig")

def write_json(path, payload):
    temp = path.with_suffix(path.suffix + ".tmp")
    temp.write_text(json.dumps(payload, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf8")
    os.replace(temp, path)

def refresh_official(cutoff):
    """Cotações spot em arquivos próprios, sem sobrescrever coletores existentes."""
    result, errors = {}, {}
    for key, series in (("brent", "DCOILBRENTEU"), ("wti", "DCOILWTICO")):
        try:
            url = "https://fred.stlouisfed.org/graph/fredgraph.csv?" + urlencode({"id": series})
            rows = csv.DictReader(io.StringIO(fetch_text(url)))
            points = []
            for row in rows:
                date = row.get("observation_date") or row.get("DATE")
                try:
                    value = float(row[series])
                    if date and date <= cutoff.isoformat() and math.isfinite(value) and value > 0:
                        points.append({"date": date, "value": value})
                except (ValueError, KeyError, TypeError):
                    continue
            if len(points) < 60:
                raise ValueError("Série incompleta")
            result[key] = {"history": points, "source": "EIA via FRED", "source_url": "https://fred.stlouisfed.org/series/" + series}
        except Exception as exc:
            errors[key] = type(exc).__name__
    try:
        start = cutoff - dt.timedelta(days=365)
        params = {"@moeda": "'USD'", "@dataInicial": "'" + start.strftime("%m-%d-%Y") + "'", "@dataFinalCotacao": "'" + cutoff.strftime("%m-%d-%Y") + "'", "$format": "json", "$top": "10000"}
        url = "https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoMoedaPeriodo(moeda=@moeda,dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)?" + urlencode(params)
        rows = json.loads(fetch_text(url))["value"]
        by_day = {}
        for row in sorted(rows, key=lambda x: x["dataHoraCotacao"]):
            if row.get("tipoBoletim") != "Fechamento":
                continue
            day = row["dataHoraCotacao"][:10]
            value = float(row["cotacaoVenda"])
            if day <= cutoff.isoformat() and math.isfinite(value) and value > 0:
                by_day[day] = value
        if len(by_day) < 60:
            raise ValueError("Série incompleta")
        result["usd-brl"] = {"history": [{"date": k, "value": v} for k, v in sorted(by_day.items())],
                             "source": "BCB · PTAX venda", "source_url": "https://www.bcb.gov.br/estabilidadefinanceira/historicocotacoes"}
    except Exception as exc:
        errors["usd-brl"] = type(exc).__name__
    return result, errors

def normalize(rows, kind, cutoff, frequency):
    points = {}
    for row in rows:
        try:
            date = dt.date.fromisoformat((row.get("date") or row.get("period_end"))[:10])
            if row.get("published_date"):
                published = dt.datetime.strptime(row["published_date"], "%m/%d/%Y %H:%M:%S").date()
                if published > cutoff:
                    continue
            value = float(row["selected"]["settlement_myr_per_tonne"] if kind == "observations" else row.get("value", row.get("price")))
            if date <= cutoff and value > 0 and math.isfinite(value):
                points[date] = value
        except (ValueError, TypeError, KeyError):
            continue
    result = sorted(points.items())
    if frequency == "monthly":
        months = {}
        for date, value in result:
            months[(date.year, date.month)] = (date, value)
        result = list(months.values())
    return result[-{"daily": 2600, "weekly": 520, "monthly": 180}[frequency]:]

def steps(start, end, frequency):
    days = max(1, (end - start).days)
    if frequency == "monthly":
        return max(1, (end.year - start.year) * 12 + end.month - start.month)
    if frequency == "weekly":
        return max(1, round(days / 7))
    return max(1, sum((start + dt.timedelta(days=i)).weekday() < 5 for i in range(1, days + 1)))

def prediction(history, target, frequency, method):
    values = [v for _, v in history]
    last = values[-1]
    if method == "mean":
        n = 3 if frequency == "monthly" else 20
        return sum(values[-n:]) / min(n, len(values))
    if method == "drift":
        n = min(6 if frequency == "monthly" else 20, len(values) - 1)
        slope = (math.log(last) - math.log(values[-1-n])) / n
        exponent = max(-2, min(2, slope * steps(history[-1][0], target, frequency)))
        return last * math.exp(exponent)
    if method == "seasonal":
        target_month = target.year * 12 + target.month
        for date, value in reversed(history):
            if date.year * 12 + date.month == target_month - 12:
                return value
        return last
    return last

def quantile(values, p):
    values = sorted(values)
    return values[round((len(values) - 1) * p)]

def evaluate(points, frequency, cutoff):
    if not points:
        return {"status": "insufficient", "horizons": [], "history": []}
    last_date, last_value = points[-1]
    tolerance = {"daily": 7, "weekly": 10, "monthly": 35}[frequency]
    stale_after = {"daily": 10, "weekly": 21, "monthly": 75}[frequency]
    history = [{"date": d.isoformat(), "value": v} for d, v in points[-400:]]
    base = {"last_date": last_date.isoformat(), "last_value": last_value, "history": history}
    if (cutoff - last_date).days > stale_after:
        return {**base, "status": "stale", "horizons": []}
    min_train = 24 if frequency == "monthly" else 35
    if len(points) < min_train:
        return {**base, "status": "insufficient", "horizons": []}
    dates = [p[0] for p in points]
    methods = ["naive", "mean", "drift"] + (["seasonal"] if frequency == "monthly" else [])
    horizons = []
    for days in HORIZONS:
        errors = {m: [] for m in methods}
        for i in range(max(min_train - 1, len(points) - 400), len(points) - 1):
            target = dates[i] + dt.timedelta(days=days)
            j = bisect.bisect_left(dates, target, lo=i + 1)
            if j >= len(points) or (dates[j] - target).days > tolerance:
                continue
            train = points[:i+1]
            for method in methods:
                pred = prediction(train, target, frequency, method)
                actual = points[j][1]
                recent = [v for _, v in train[-31:]]
                scale = sum(abs(b-a) for a,b in zip(recent,recent[1:])) / max(1,len(recent)-1)
                errors[method].append((abs(actual - pred), math.log(actual / pred), pred-actual,
                                       actual, pred, train[-1][1], scale))
        n = len(errors["naive"])
        target = cutoff + dt.timedelta(days=days)
        if n < 20:
            horizons.append({"days": days, "target": target.isoformat(), "status": "reference",
                             "origins": n, "central": last_value, "change_pct": 0, "method": "naive"})
            continue
        scores = {m: sum(x[0] for x in errors[m]) / n for m in methods}
        best = min(scores, key=scores.get)
        # Exige melhoria mínima para trocar a referência simples.
        method = best if scores[best] < scores["naive"] * 0.95 else "naive"
        central = prediction(points, target, frequency, method)
        residuals = [x[1] for x in errors[method]]
        low, high = quantile(residuals, .1), quantile(residuals, .9)
        selected = errors[method]
        scaled = [x[0]/x[6] for x in selected if x[6] > 0]
        directional = sum((x[4] > x[5]) == (x[3] > x[5]) for x in selected) / n
        horizons.append({"days": days, "target": target.isoformat(), "status": "estimated",
                         "central": central, "lower": central * math.exp(low), "upper": central * math.exp(high),
                         "change_pct": 100 * (central / last_value - 1), "method": method,
                         "origins": n, "mae": scores[method], "naive_mae": scores["naive"],
                         "nominal_interval": 0.8,
                         "rmse": math.sqrt(sum(x[2]**2 for x in selected)/n),
                         "bias": sum(x[2] for x in selected)/n,
                         "mase": sum(scaled)/len(scaled) if scaled else None,
                         "wape": sum(x[0] for x in selected)/sum(abs(x[3]) for x in selected),
                         "direction_accuracy": directional,
                         "calibration_coverage": sum(low <= x[1] <= high for x in selected)/n})
    return {**base, "status": "estimated" if any(h["status"] == "estimated" for h in horizons) else "reference",
            "horizons": horizons}

def main():
    now = dt.datetime.now(UTC)
    cutoff = now.date()
    fresh, errors = refresh_official(cutoff) if os.environ.get("REFRESH_OFFICIAL") == "1" else ({}, {})
    try:
        previous = {a["id"]: a for a in json.loads((DATA / "mercado-futuro.json").read_text(encoding="utf8"))["assets"]}
    except (OSError, ValueError, KeyError):
        previous = {}
    assets = []
    for key, name, filename, unit, frequency, kind in SPECS:
        try:
            raw = json.loads((DATA / filename).read_text(encoding="utf8"))
        except (OSError, ValueError):
            raw = {}
        source = fresh.get(key, raw)
        points = normalize(source.get("history" if key in fresh else kind, []), "history" if key in fresh else kind, cutoff, frequency)
        cached = previous.get(key, {})
        cached_points = normalize(cached.get("history", []), "history", cutoff, frequency)
        if key not in fresh and cached_points and (not points or cached_points[-1][0] > points[-1][0]):
            points = cached_points
            source = cached
        result = evaluate(points, frequency, cutoff)
        if key == "soja-usda" and raw.get("filters", {}).get("quote_type") == "Basis":
            result = {**result, "status": "needs_review", "horizons": []}
        url = source.get("source_url") or (raw.get("observations") or [{}])[-1].get("source_url")
        assets.append({"id": key, "name": name, "unit": unit, "frequency": frequency,
                       "source": source.get("source") or source.get("market") or "Fonte não identificada",
                       "source_url": url, "refresh_error": errors.get(key) or (cached.get("refresh_error") if not fresh and not errors else None), **result})
    payload = {"schema_version": 1, "generated_at": now.isoformat(), "cutoff": cutoff.isoformat(),
               "method_note": "Referências univariadas; intervalos empíricos de erros retrospectivos, sujeitos a mudança de regime.",
               "assets": assets}
    write_json(DATA / "mercado-futuro.json", payload)
    print("Mercado futuro:", len(assets), "séries;", len(errors), "falhas de coleta externa.")

if __name__ == "__main__":
    main()
