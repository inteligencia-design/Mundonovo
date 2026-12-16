"""Imagens de capa declaradas pela própria publicação."""
import hashlib
import io
import ipaddress
import socket
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from PIL import Image, ImageOps


def public_https(url):
    try:
        parts = urlsplit(url)
        if parts.scheme != "https" or not parts.hostname or parts.username or parts.password or parts.port not in (None, 443):
            return False
        addresses = socket.getaddrinfo(parts.hostname, 443, type=socket.SOCK_STREAM)
        return bool(addresses) and all(ipaddress.ip_address(entry[4][0]).is_global for entry in addresses)
    except (ValueError, OSError):
        return False


class SafeRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not public_https(newurl):
            raise ValueError("Redirecionamento inválido")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def fetch_bytes(url, limit):
    if not public_https(url):
        raise ValueError("URL inválida")
    request = Request(url, headers={"User-Agent": "MundoNovoNoticias/1.0", "Accept": "*/*"})
    with build_opener(SafeRedirect()).open(request, timeout=12) as response:
        data = response.read(limit + 1)
        final_url = response.url
    if len(data) > limit:
        raise ValueError("Arquivo acima do limite")
    return data, final_url


class CoverParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.candidates = {}

    def handle_starttag(self, tag, attrs):
        if tag.lower() != "meta":
            return
        attrs = dict(attrs)
        key = (attrs.get("property") or attrs.get("name") or "").lower()
        value = attrs.get("content") or ""
        if key in ("og:image", "og:image:secure_url", "twitter:image", "twitter:image:src") and value:
            self.candidates.setdefault(key, value)


def cover_urls(page, html):
    parser = CoverParser()
    parser.feed(html)
    for key in ("og:image:secure_url", "og:image", "twitter:image", "twitter:image:src"):
        if key in parser.candidates:
            yield urljoin(page, parser.candidates[key])


def save_publisher_cover(item, directory):
    if item.get("link_kind") != "article":
        return None
    page = item.get("url", "")
    try:
        document, final_page = fetch_bytes(page, 2_000_000)
        if urlsplit(final_page).hostname.removeprefix("www.") != urlsplit(page).hostname.removeprefix("www."):
            return None
        for url in cover_urls(final_page, document.decode("utf-8", errors="replace")):
            try:
                data, _ = fetch_bytes(url, 8_000_000)
                with Image.open(io.BytesIO(data)) as source:
                    if source.width * source.height > 30_000_000 or min(source.size) < 150:
                        continue
                    image = ImageOps.exif_transpose(source).convert("RGB")
                    image = ImageOps.fit(image, (800, 450), method=Image.Resampling.LANCZOS)
                    output = io.BytesIO()
                    image.save(output, "JPEG", quality=82, optimize=True)
                content = output.getvalue()
                filename = hashlib.sha256(content).hexdigest()[:24] + ".jpg"
                (directory / filename).write_bytes(content)
                return {"url": "./data/news-images/" + filename, "page": final_page,
                        "author": item.get("source", "Veículo original"), "kind": "publisher"}
            except (OSError, ValueError, Image.DecompressionBombError):
                continue
    except (OSError, ValueError, AttributeError):
        pass
    return None
