"""Rebuild the Banner 11 palm balance from the public USDA PSD oilseeds archive."""
import csv
from datetime import date
import io
import json
from pathlib import Path
import sys
from urllib.request import urlopen
from zipfile import ZipFile

SOURCE = "https://apps.fas.usda.gov/psdonline/downloads/psd_oilseeds_csv.zip"
PRODUCTS = {"Oil, Palm": "palma", "Oil, Palm Kernel": "palmiste"}
FIELDS = {"Production": "production", "Domestic Consumption": "consumption", "Ending Stocks": "stocks"}
archive = Path(sys.argv[1]).read_bytes() if len(sys.argv) > 1 else urlopen(SOURCE, timeout=90).read()
balances = {}
with ZipFile(io.BytesIO(archive)) as zipped, zipped.open("psd_oilseeds.csv") as data:
    for row in csv.DictReader(io.TextIOWrapper(data, encoding="utf-8-sig")):
        product = PRODUCTS.get(row["Commodity_Description"])
        field = FIELDS.get(row["Attribute_Description"])
        if not product or not field or row["Unit_Description"] != "(1000 MT)":
            continue
        year = int(row["Market_Year"])
        country = row["Country_Name"]
        entry = balances.setdefault(year, {}).setdefault(product, {}).setdefault(country, {})
        if field in entry:
            raise ValueError(f"Duplicate {product}/{year}/{country}/{field}")
        entry[field] = float(row["Value"])
        release = date(int(row["Calendar_Year"]), int(row["Month"]), 1).isoformat()[:7]
        entry["release"] = max(entry.get("release", ""), release)
years = sorted(balances)[-3:]
for year in years:
    for product in PRODUCTS.values():
        for country, entry in balances[year][product].items():
            if not all(field in entry for field in FIELDS.values()):
                raise ValueError(f"Incomplete balance for {year}/{product}/{country}")
# Use the earlier of the two latest release months so both products must be current.
reference_month = min(
    max(entry["release"] for year in years for entry in balances[year][product].values())
    for product in PRODUCTS.values()
)
output = {
    "source": SOURCE,
    "unit": "1000 MT",
    "reference_month": reference_month,
    "years": {year: balances[year] for year in years},
}
path = Path(__file__).resolve().parents[1] / "data" / "palm-balance.json"
path.write_text(json.dumps(output, ensure_ascii=False, separators=(",", ":")) + "\n")
