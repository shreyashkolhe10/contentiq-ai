"""Website text via LangChain's UnstructuredURLLoader."""
import logging
import re
from urllib.parse import urlparse

from loaders.base import LoadedContent
from utils.errors import (
    ConfigurationError,
    ContentExtractionError,
    EmptyContentError,
    InvalidURLError,
)

log = logging.getLogger("contentiq.website")

MAX_PAGE_BYTES = 5 * 1024 * 1024
REQUEST_TIMEOUT_SECONDS = 20
USER_AGENT = "Mozilla/5.0 (compatible; ContentIQ/1.0)"
HEADERS = {"User-Agent": USER_AGENT}
ALLOWED_TYPES = ("text/html", "application/xhtml+xml", "text/plain")


def _preflight(url: str):
    """
    One guarded GET before the real extraction. It gives us: the final URL after redirects, a content
    type and size check, and the page <title>.

    unstructured's safe_get refuses private/loopback/link-local addresses (including via DNS and on
    every redirect hop), which is what protects this server from being pointed at internal services.
    """
    try:
        from unstructured.safe_http import UnsafeURLError, safe_get
    except ImportError as exc:
        raise ConfigurationError("Upgrade the 'unstructured' package (>=0.27.39) in the Conda env") from exc

    import requests

    try:
        response = safe_get(url, headers=HEADERS, timeout=REQUEST_TIMEOUT_SECONDS)
    except UnsafeURLError as exc:
        log.warning("Blocked URL %s: %s", url, exc)
        if "resolve" in str(exc).lower():  # DNS failure, not a security block
            raise ContentExtractionError("Could not find that website") from exc
        raise InvalidURLError("Private network addresses are not allowed") from exc
    except requests.RequestException as exc:
        log.warning("Fetch failed for %s: %s", url, exc)
        raise ContentExtractionError("Could not reach that website") from exc

    if response.status_code >= 400:
        raise ContentExtractionError(f"The website returned an error (HTTP {response.status_code})")
    content_type = response.headers.get("Content-Type", "").split(";")[0].strip().lower()
    if content_type not in ALLOWED_TYPES:
        raise ContentExtractionError("That link is not a web page (unsupported content type)")
    if len(response.content) > MAX_PAGE_BYTES:
        raise ContentExtractionError("That page is too large to process")
    return response


def _page_title(html: bytes, fallback: str) -> str:
    from bs4 import BeautifulSoup

    soup = BeautifulSoup(html[:500_000], "html.parser")
    candidates = [
        soup.title.string if soup.title and soup.title.string else None,
        (soup.find("meta", property="og:title") or {}).get("content"),
    ]
    for c in candidates:
        if c and c.strip():
            return re.sub(r"\s+", " ", c).strip()[:200]
    return fallback


def load_website(url: str) -> LoadedContent:
    response = _preflight(url)
    final_url = response.url
    title = _page_title(response.content, fallback=urlparse(final_url).hostname or "Web page")

    from langchain_community.document_loaders import UnstructuredURLLoader

    try:
        docs = UnstructuredURLLoader(
            urls=[final_url], continue_on_failure=False, mode="single", headers=HEADERS
        ).load()
    except Exception as exc:  # noqa: BLE001
        log.warning("UnstructuredURLLoader failed (%s): %s", type(exc).__name__, exc)
        raise ContentExtractionError("Could not extract text from that page") from exc

    text = "\n\n".join(d.page_content for d in docs if d.page_content).strip()
    text = re.sub(r"\n{3,}", "\n\n", text)
    if not text:
        raise EmptyContentError("No readable text was found on that page")

    return LoadedContent(source_type="website", source_url=final_url, title=title, text=text)
