"""YouTube transcripts via LangChain's YoutubeLoader (youtube-transcript-api underneath)."""
import json
import logging
import re
import urllib.parse
import urllib.request

from loaders.base import LoadedContent
from utils.errors import (
    ContentExtractionError,
    EmptyContentError,
    InvalidURLError,
    TranscriptUnavailableError,
)

log = logging.getLogger("contentiq.youtube")

VIDEO_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
CHUNK_SECONDS = 60
# Preference order for caption language; the first one the video has is used.
CAPTION_LANGUAGES = ["en", "hi", "mr"]


def extract_video_id(url: str) -> str:
    """Pull the 11-character video id out of watch / youtu.be / shorts / embed / live links."""
    parsed = urllib.parse.urlparse(url)
    host = (parsed.hostname or "").lower()
    candidate = None
    if host == "youtu.be":
        candidate = parsed.path.lstrip("/").split("/")[0]
    elif parsed.path == "/watch":
        candidate = urllib.parse.parse_qs(parsed.query).get("v", [None])[0]
    else:
        m = re.match(r"^/(shorts|embed|live|v)/([^/?#]+)", parsed.path)
        if m:
            candidate = m.group(2)
    if not candidate or not VIDEO_ID_RE.match(candidate):
        raise InvalidURLError("This does not look like a link to a single YouTube video")
    return candidate


def fetch_title(video_id: str) -> str:
    """Best-effort title through YouTube's public oEmbed endpoint (no API key, no pytube)."""
    fallback = f"YouTube video {video_id}"
    watch_url = f"https://www.youtube.com/watch?v={video_id}"
    endpoint = "https://www.youtube.com/oembed?format=json&url=" + urllib.parse.quote(watch_url, safe="")
    try:
        with urllib.request.urlopen(endpoint, timeout=8) as resp:  # fixed host, our own constructed URL
            title = json.load(resp).get("title", "")
        return title.strip()[:200] or fallback
    except Exception as exc:  # noqa: BLE001 - a missing title must never fail the job
        log.warning("Could not fetch video title: %s", exc)
        return fallback


def _translate_error(exc: Exception) -> Exception:
    """Map youtube-transcript-api failures to our typed errors (matched by name: they vary by version)."""
    name = type(exc).__name__
    if name in ("TranscriptsDisabled", "NoTranscriptFound", "NotTranslatable", "TranslationLanguageNotAvailable"):
        return TranscriptUnavailableError("No transcript is available for this video")
    if name in ("VideoUnavailable", "VideoUnplayable", "InvalidVideoId", "AgeRestricted"):
        return ContentExtractionError("The video is unavailable, private, or restricted")
    if name in ("IpBlocked", "RequestBlocked", "YouTubeRequestFailed", "PoTokenRequired"):
        return ContentExtractionError("YouTube refused the transcript request. Try again later")
    return ContentExtractionError("Could not read the video transcript")


def load_youtube(url: str) -> LoadedContent:
    video_id = extract_video_id(url)

    # Imported here so unrelated actions (health, ping) start fast.
    from langchain_community.document_loaders import YoutubeLoader
    from langchain_community.document_loaders.youtube import TranscriptFormat

    loader = YoutubeLoader(
        video_id=video_id,
        add_video_info=False,  # pytube-based metadata is unreliable; we use oEmbed instead
        language=CAPTION_LANGUAGES,
        transcript_format=TranscriptFormat.CHUNKS,  # keeps start times for timestamp links
        chunk_size_seconds=CHUNK_SECONDS,
    )
    try:
        docs = loader.load()
    except Exception as exc:  # noqa: BLE001
        log.warning("YoutubeLoader failed (%s): %s", type(exc).__name__, exc)
        raise _translate_error(exc) from exc

    if not docs:  # the loader returns [] when captions are disabled
        raise TranscriptUnavailableError("No transcript is available for this video")

    segments = []
    for doc in docs:
        text = doc.page_content.strip()
        if text:
            segments.append({"start": int(doc.metadata.get("start_seconds", 0)), "text": text})
    full_text = " ".join(seg["text"] for seg in segments).strip()
    if not full_text:
        raise EmptyContentError("The transcript is empty")

    return LoadedContent(
        source_type="youtube",
        source_url=f"https://www.youtube.com/watch?v={video_id}",
        title=fetch_title(video_id),
        text=full_text,
        segments=segments,
    )
