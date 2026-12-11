"""Input validation. Node validates too, but the engine never assumes its input is clean."""
import ipaddress
import re
from urllib.parse import urlparse

import validators as validators_lib

from utils.errors import InvalidInputError, InvalidURLError

# MongoDB ObjectId: 24 hex characters. Node supplies these; we only check their shape.
OBJECT_ID_RE = re.compile(r"^[a-f0-9]{24}$")

MAX_URL_LENGTH = 2048
YOUTUBE_HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"}


def validate_object_id(value, field: str) -> str:
    if not isinstance(value, str) or not OBJECT_ID_RE.match(value):
        raise InvalidInputError(f"'{field}' must be a valid id")
    return value


def validate_http_url(value) -> str:
    """Accept only well-formed public http(s) URLs. Rejects localhost and private IP literals."""
    if not isinstance(value, str) or not value.strip():
        raise InvalidURLError("A URL is required")
    url = value.strip()
    if len(url) > MAX_URL_LENGTH:
        raise InvalidURLError("The URL is too long")

    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise InvalidURLError("The URL must start with http:// or https://")
    if validators_lib.url(url) is not True:
        raise InvalidURLError("The URL is not valid")

    host = parsed.hostname.lower()
    if host == "localhost" or host.endswith(".local"):
        raise InvalidURLError("Local addresses are not allowed")
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        ip = None  # a normal hostname
    if ip and (ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved):
        raise InvalidURLError("Private network addresses are not allowed")
    return url


def detect_source_type(url: str) -> str:
    """'youtube' or 'website'."""
    host = (urlparse(url).hostname or "").lower()
    return "youtube" if host in YOUTUBE_HOSTS else "website"
