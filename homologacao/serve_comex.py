"""Local homologation server: public MDIC queries, no production writes."""
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
API = "https://api-comexstat.mdic.gov.br"
STATIC = {
    "/": ("homologacao/mundo-comex.html", "text/html; charset=utf-8"),
    "/homologacao/mundo-comex.html": ("homologacao/mundo-comex.html", "text/html; charset=utf-8"),
    "/assets/mundonovo-trade-logo-oficial.svg": ("assets/mundonovo-trade-logo-oficial.svg", "image/svg+xml"),
    "/data/mundo-comex.json": ("data/mundo-comex.json", "application/json"),
}
class Handler(BaseHTTPRequestHandler):
    def reply(self, status, data, content_type="application/json"):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)
    def fail(self, status, message):
        self.reply(status, json.dumps({"success": False, "message": message}).encode())
    def upstream(self, path, body=None):
        try:
            req = Request(API + path, data=body, headers={"Content-Type":"application/json", "Accept":"application/json"})
            with urlopen(req, timeout=75) as response:
                data = response.read(25_000_001)
            if len(data) > 25_000_000:
                return self.fail(413, "Resposta excede o limite local; reduza o período.")
            self.reply(200, data)
        except HTTPError as e:
            self.fail(e.code, "MDIC HTTP " + str(e.code))
        except (URLError, TimeoutError):
            self.fail(502, "Não foi possível acessar o MDIC.")
    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/comex-api/general/dates/updated":
            return self.upstream("/general/dates/updated")
        if path not in STATIC:
            return self.fail(404, "Rota não disponível")
        file, mime = STATIC[path]
        try:
            self.reply(200, (ROOT / file).read_bytes(), mime)
        except OSError:
            self.fail(404, "Arquivo não encontrado")
    def do_POST(self):
        if self.path != "/comex-api/general?language=pt":
            return self.fail(404, "Rota não disponível")
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 16000:
                return self.fail(413, "Consulta excede o limite")
            body = self.rfile.read(length)
            obj = json.loads(body)
            if obj.get("flow") not in ("import", "export"):
                raise ValueError()
            filters = obj.get("filters", [])
            if len(filters) != 1 or filters[0].get("filter") not in ("ncm", "heading"):
                raise ValueError()
            codes = filters[0]["values"]
            if not 1 <= len(codes) <= 20 or not all(isinstance(x, int) for x in codes):
                raise ValueError()
        except (ValueError, TypeError, KeyError, AttributeError):
            return self.fail(400, "Consulta inválida")
        self.upstream("/general?language=pt", body)
if __name__ == "__main__":
    print("Homologação local: http://127.0.0.1:8765/homologacao/mundo-comex.html")
    ThreadingHTTPServer(("127.0.0.1", 8765), Handler).serve_forever()
