#!/usr/bin/env python3
"""Previsões auditáveis de referência. Somente dados disponíveis no corte."""
import re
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
HORIZONS = (30, 60, 90, 120)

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

def eia_spot(key, cutoff):
    code = {"brent": "rbrte", "wti": "rwtc"}[key]
    url = f"https://www.eia.gov/dnav/pet/hist/{code}d.htm"
    points = []
    for row in fetch_text(url).split("</tr>"):
        week = re.search(r"(\d{4} [A-Z][a-z]{2}-\s*\d{1,2}) to ", row)
        cells = re.findall(r"""<td\s+class=["']B3["']\s*>([^<]*)</td>""", row, flags=re.I)
        if not week or len(cells) != 5:
            continue
        monday = dt.datetime.strptime(week[1].replace("- ", "-"), "%Y %b-%d").date()
        if monday.weekday() != 0:
            continue
        for offset, price in enumerate(cells):
            price = price.strip()
            day = monday + dt.timedelta(days=offset)
            if day <= cutoff and re.fullmatch(r"\d+(?:\.\d+)?", price) and float(price) > 0:
                points.append({"date": day.isoformat(), "value": float(price)})
    if len(points) < 60:
        raise ValueError("EIA incompleta")
    return {"history": points, "source": "EIA", "source_url": url}

def refresh_official(cutoff):
    """Cotações spot em arquivos próprios, sem sobrescrever coletores existentes."""
    result, errors = {}, {}
    for key, series in (("brent", "DCOILBRENTEU"), ("wti", "DCOILWTICO")):
        try:
            url = "https://fred.stlouisfed.org/graph/fredgraph.csv?" + urlencode({"id": series, "cosd": (cutoff - dt.timedelta(days=1500)).isoformat()})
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
            try:
                result[key] = eia_spot(key, cutoff)
            except Exception:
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
    weeks, remainder = divmod(days, 7)
    return max(1, weeks * 5 + sum((start + dt.timedelta(days=i)).weekday() < 5
                                 for i in range(1, remainder + 1)))

def prediction(history, target, frequency, method):
    values = [v for _, v in history]
    last = values[-1]
    if method in ("trend_short", "trend_long"):
        windows = {"daily": (20, 60), "weekly": (8, 26), "monthly": (6, 24)}
        n = min(len(values), windows[frequency][method == "trend_long"])
        logs = [math.log(v) for v in values[-n:]]
        midpoint = (n - 1) / 2
        slope = sum((i - midpoint) * v for i, v in enumerate(logs)) / sum((i - midpoint)**2 for i in range(n))
        k = steps(history[-1][0], target, frequency)
        decay = max(2, n / 2)
        damped_steps = decay * (1 - math.exp(-k / decay))
        return last * math.exp(max(-0.5, min(0.5, slope * damped_steps)))
    if method == "reversion":
        n = {"daily": 60, "weekly": 26, "monthly": 12}[frequency]
        baseline = sum(math.log(v) for v in values[-n:]) / min(n, len(values))
        k = steps(history[-1][0], target, frequency)
        return math.exp(math.log(last) + (baseline - math.log(last)) * (1 - math.exp(-k / n)))
    if method == "seasonal":
        month = target.year * 12 + target.month
        for date, value in reversed(history):
            if date.year * 12 + date.month == month - 12:
                return math.sqrt(last * value)
        return last
    return last

def quantile(values, p):
    values = sorted(values)
    return values[round((len(values) - 1) * p)]

def ensemble_weights(samples, methods):
    scores = {m: sum(abs(row["pred"][m] - row["actual"]) for row in samples) / len(samples)
              for m in methods}
    best = min(scores.values())
    if best <= 1e-12:
        return {m: float(m == min(scores, key=scores.get)) for m in methods}
    raw = {m: math.exp(-4 * min(10, scores[m] / best - 1)) for m in methods}
    total = sum(raw.values())
    return {m: w / total for m, w in raw.items()}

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
    methods = ["naive", "trend_short", "trend_long", "reversion"] + (["seasonal"] if frequency == "monthly" else [])
    horizons = []
    for days in HORIZONS:
        samples = []
        for i in range(max(min_train - 1, len(points) - 240), len(points) - 1):
            target = dates[i] + dt.timedelta(days=days)
            j = bisect.bisect_left(dates, target, lo=i + 1)
            if j >= len(points) or (dates[j] - target).days > tolerance:
                continue
            train = points[:i+1]
            samples.append({"origin": dates[i], "end": dates[j], "actual": points[j][1],
                            "last": train[-1][1],
                            "pred": {m: prediction(train, target, frequency, m) for m in methods}})
        target = cutoff + dt.timedelta(days=days)
        split = int(len(samples) * .7)
        holdout = samples[split:]
        training = [s for s in samples[:split] if holdout and s["end"] < holdout[0]["origin"]]
        independent = len(training) >= 20 and len(holdout) >= 20
        calibration = training if independent else samples
        weights = ensemble_weights(calibration, methods) if calibration else {m: float(m == "naive") for m in methods}
        projections = {m: prediction(points, target, frequency, m) for m in methods}
        central = sum(weights[m] * projections[m] for m in methods)
        h = {"days": days, "target": target.isoformat(), "status": "estimated" if independent else "reference",
             "central": central, "change_pct": 100 * (central / last_value - 1), "method": "ensemble",
             "origins": len(holdout) if independent else len(samples), "weights": weights,
             "validation": "holdout" if independent else "limited"}
        if days == 90:
            h["contributions_pp"] = {m: 100 * weights[m] * (projections[m] / last_value - 1) for m in methods}
        if independent:
            pairs = [(s["actual"], sum(weights[m] * s["pred"][m] for m in methods), s["last"]) for s in holdout]
            residuals = [math.log(a / p) for a, p, _ in pairs]
            low, high = quantile(residuals, .1), quantile(residuals, .9)
            n = len(pairs)
            mae = sum(abs(a-p) for a,p,_ in pairs) / n
            naive_mae = sum(abs(a-l) for a,_,l in pairs) / n
            scale = sum(abs(b[1]-a[1]) for a,b in zip(points, points[1:])) / max(1,len(points)-1)
            h.update(lower=central * math.exp(low), upper=central * math.exp(high), nominal_interval=.8,
                     mae=mae, naive_mae=naive_mae, rmse=math.sqrt(sum((p-a)**2 for a,p,_ in pairs)/n),
                     bias=sum(p-a for a,p,_ in pairs)/n, mase=mae/scale if scale else None,
                     wape=sum(abs(a-p) for a,p,_ in pairs)/sum(a for a,_,_ in pairs),
                     direction_accuracy=sum((p>l)==(a>l) for a,p,l in pairs)/n,
                     calibration_coverage=sum(low <= r <= high for r in residuals)/n)
        horizons.append(h)
    return {**base, "status": "estimated" if any(h["status"] == "estimated" for h in horizons) else "reference",
            "horizons": horizons}

def historical_scenario_band(points, days, central, frequency="daily"):
    """Faixa descritiva de retornos sobrepostos, sem validação preditiva."""
    dates = [d for d, _ in points]
    returns = []
    for i in range(max(0, len(points) - 500), len(points) - 1):
        target = dates[i] + dt.timedelta(days=days)
        j = bisect.bisect_left(dates, target, lo=i + 1)
        if j < len(points) and (dates[j] - target).days <= {"daily": 7, "weekly": 10, "monthly": 35}[frequency]:
            returns.append(math.log(points[j][1] / points[i][1]))
    if len(returns) < 8:
        return {}
    midpoint = quantile(returns, .5)
    return {"lower": central * math.exp(quantile(returns, .1) - midpoint),
            "upper": central * math.exp(quantile(returns, .9) - midpoint),
            "band_method": "historical_scenario",
            "band_samples": len(returns)}

def main():
    now = dt.datetime.now(UTC)
    cutoff = now.date()
    fresh, errors = refresh_official(cutoff) if os.environ.get("REFRESH_OFFICIAL") == "1" else ({}, {})
    try:
        prior_payload = json.loads((DATA / "mercado-futuro.json").read_text(encoding="utf8"))
        previous = {a["id"]: a for a in prior_payload["assets"]}
    except (OSError, ValueError, KeyError):
        prior_payload = {}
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
        if cached_points and (not points or cached_points[-1][0] > points[-1][0]):
            points = cached_points
            source = cached
        if key == "usd-brl" and points:
            # O coletor PTAX do portal também recebe boletins parciais.
            try:
                local = json.loads((DATA / "usd-brl-history.json").read_text(encoding="utf8"))
                closes = normalize([{"date": r["time"], "value": r["value"]}
                                    for r in local["points"] if r.get("type") == "Fechamento"],
                                   "history", cutoff, frequency)
                points.extend(p for p in closes if p[0] > points[-1][0])
            except (OSError, ValueError, KeyError, TypeError, AttributeError):
                pass
        result = evaluate(points, frequency, cutoff)
        if key in ("usd-brl", "fcpo", "brent", "wti", "oleo-soja"):
            for horizon in result.get("horizons", []):
                if "lower" not in horizon and (key != "usd-brl" or horizon["days"] == 120):
                    horizon.update(historical_scenario_band(points, horizon["days"], horizon["central"], frequency))
        if key == "soja-usda" and raw.get("filters", {}).get("quote_type") == "Basis":
            result = {**result, "status": "needs_review", "horizons": []}
        latest_record = (raw.get(kind) or [{}])[-1]
        url = source.get("source_url") or latest_record.get("source_url")
        if key in ("soja-maringa", "oleo-soja") and source is raw:
            url = latest_record.get("source_url") or url
        price_basis = source.get("price_basis")
        if key == "fcpo" and price_basis == "reference_quote":
            name += " (referência)"
            result["price_basis"] = price_basis
        if key in ("brent", "wti") and price_basis == "reference_cfd":
            name = name.split(" · ", 1)[0] + " · CFD (referência)"
            result["price_basis"] = price_basis
        assets.append({"id": key, "name": name, "unit": unit, "frequency": frequency,
                       "source": source.get("source") or source.get("market") or "Fonte não identificada",
                       "source_url": url, "refresh_error": None if price_basis == "reference_cfd" else (
                           errors.get(key) or (cached.get("refresh_error") if not fresh and not errors else None)), **result})
    payload = {"schema_version": 1, "model_version": 4, "generated_at": now.isoformat(), "cutoff": cutoff.isoformat(),
               "method_note": "Combinação de tendências amortecidas, reversão à média e referência ingênua. Pesos calibrados por erro histórico; intervalos empíricos sujeitos a mudança de regime.",
               "assets": assets}
    if {k: v for k, v in payload.items() if k != "generated_at"} != {
            k: v for k, v in prior_payload.items() if k != "generated_at"}:
        write_json(DATA / "mercado-futuro.json", payload)
    print("Mercado futuro:", len(assets), "séries;", len(errors), "falhas de coleta externa.")

if __name__ == "__main__":
    main()
