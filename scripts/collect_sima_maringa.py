"""Collect Maringá soybean quotes from DERAL's public SIMA bulletins."""
import datetime as dt
from html.parser import HTMLParser
from io import BytesIO
import json
import math
import re
from urllib.parse import urljoin, urlsplit
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET
from zipfile import BadZipFile, ZipFile

from mercado_futuro import DATA, write_json

INDEX = "https://www.agricultura.pr.gov.br/Cotacao-Diaria-SIMA"
HOST = urlsplit(INDEX).netloc
PRODUCT = "soja industrial tipo 1 sc 60 kg"


class Links(HTMLParser):
    def __init__(self, base):
        super().__init__()
        self.base = base
        self.urls = []

    def handle_starttag(self, tag, attrs):
        href = dict(attrs).get("href")
        if tag == "a" and href:
            url = urljoin(self.base, href)
            target = urlsplit(url)
            if target.scheme == "https" and target.netloc == HOST:
                self.urls.append(url)


def download(url):
    request = Request(url, headers={"User-Agent": "MundoNovoForecast/1.0"})
    with urlopen(request, timeout=20) as response:
        location = urlsplit(response.url)
        if location.scheme != "https" or location.netloc != HOST:
            raise ValueError("Redirecionamento fora da fonte oficial")
        body = response.read(5_000_001)
    if len(body) > 5_000_000:
        raise ValueError("Arquivo SIMA acima do tamanho esperado")
    return body


def links(url):
    page = Links(url)
    page.feed(download(url).decode("utf-8"))
    return list(dict.fromkeys(page.urls))


def read_quote(body, day):
    with ZipFile(BytesIO(body)) as workbook:
        strings = [
            "".join(node.text or "" for node in item.findall(".//{*}t"))
            for item in ET.fromstring(workbook.read("xl/sharedStrings.xml")).findall("{*}si")
        ]
        quotes = set()
        for name in workbook.namelist():
            if not re.fullmatch(r"xl/worksheets/sheet\d+\.xml", name):
                continue
            rows = []
            for row in ET.fromstring(workbook.read(name)).findall(".//{*}row"):
                cells = {}
                for cell in row.findall("{*}c"):
                    value = cell.findtext("{*}v")
                    if value is not None and cell.get("t") != "e":
                        col = re.sub(r"\d+$", "", cell.attrib["r"])
                        cells[col] = " ".join((strings[int(value)] if cell.get("t") == "s" else value).lower().split())
                rows.append(cells)
            header_text = " ".join(value for row in rows[:5] for value in row.values())
            if day.strftime("%d/%m/%Y") not in header_text or "cotação de compra pelos atacadistas" not in header_text:
                continue
            columns = {col for row in rows[:8] for col, value in row.items() if value == "maringá"}
            if len(columns) != 1:
                continue
            column = columns.pop()
            for minimum, common in zip(rows, rows[1:]):
                if minimum.get("A") == PRODUCT and minimum.get("B") == "min" and common.get("B") == "m_c":
                    try:
                        price = float(common.get(column, "").replace(",", "."))
                    except ValueError:
                        continue
                    if math.isfinite(price) and 0 < price < 1000:
                        quotes.add(price)
    if len(quotes) != 1:
        raise ValueError(f"Preço mais comum de Maringá ausente ou divergente em {day}")
    return quotes.pop()


def main():
    output = DATA / "soy-maringa-history.json"
    data = json.loads(output.read_text(encoding="utf-8"))
    history = {row["date"]: row for row in data["history"]}
    reports = [url for url in links(INDEX) if re.fullmatch(r"/Pagina/Cotacao-Diaria-SIMA-\d+", urlsplit(url).path)]
    if not reports:
        raise ValueError("Índice SIMA sem boletins")
    found = False
    today = dt.date.today()
    for report in reports[:4]:
        try:
            for url in links(report):
                stamp = re.search(r"/(\d{2}-\d{2}-\d{4})[^/]*\.xlsx$", urlsplit(url).path, re.I)
                if not stamp:
                    continue
                day = dt.datetime.strptime(stamp[1], "%d-%m-%Y").date()
                if day > today:
                    continue
                # Read recent reports again so same-date corrections are applied.
                value = read_quote(download(url), day)
                history[day.isoformat()] = {"date": day.isoformat(), "value": value, "source_url": url}
                found = True
        except (OSError, ValueError, KeyError, BadZipFile, ET.ParseError) as error:
            print(f"Boletim SIMA ignorado: {error}")
    if not found:
        raise ValueError("Nenhuma cotação SIMA validada")
    rows = [history[day] for day in sorted(history)]
    if rows != data["history"]:
        data["history"] = rows
        write_json(output, data)
        print("SIMA Maringá:", rows[-1]["date"], rows[-1]["value"])


if __name__ == "__main__":
    main()
