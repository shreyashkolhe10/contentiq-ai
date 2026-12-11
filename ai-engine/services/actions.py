"""
Action registry: maps the `action` string in a request to a Python handler.
Later phases register their actions here (summarize, ingest, chat, ...).
"""
import logging
from typing import Callable

from config.settings import Settings
from loaders.website_loader import load_website
from loaders.youtube_loader import load_youtube
from services import llm_service, rag_service, summarizer
from utils.errors import EngineError, InvalidInputError
from utils.validators import detect_source_type, validate_http_url, validate_object_id

log = logging.getLogger("contentiq.actions")

MAX_PING_PROMPT = 2000


def _health(settings: Settings, _request: dict) -> dict:
    """Is Ollama running and is the configured model installed?"""
    return llm_service.get_ollama_status(settings)


def _ping(settings: Settings, request: dict) -> dict:
    """Smoke test of the LangChain chain: prompt template -> Ollama -> output parser."""
    prompt = (request.get("payload") or {}).get("prompt", "Say hello in one short sentence.")
    if not isinstance(prompt, str) or not prompt.strip() or len(prompt) > MAX_PING_PROMPT:
        raise InvalidInputError(f"'prompt' must be 1-{MAX_PING_PROMPT} characters")
    text = llm_service.run_prompt(settings, "{prompt}", {"prompt": prompt})
    return {"model": settings.ollama_model, "response": text}


def _language_key(payload: dict) -> str:
    key = str(payload.get("language", "english")).lower()
    summarizer.language_config(key)  # raises InvalidInputError("Unsupported language")
    return key


def _summarize(settings: Settings, request: dict) -> dict:
    """Extract a YouTube transcript or web page, then produce short/detailed/bullet summaries."""
    payload = request.get("payload") or {}
    url = validate_http_url(payload.get("url"))
    language_key = _language_key(payload)

    # Fail fast: don't download anything if the model can't be used anyway.
    llm_service.ensure_ollama_ready(settings)

    source_type = detect_source_type(url)
    content = load_youtube(url) if source_type == "youtube" else load_website(url)
    result = summarizer.summarize_text(settings, content.text, language_key)

    # Index for chat right away. Best effort: a failure here must not lose the summary, because Node
    # will index lazily on the first chat message instead (see answer_question's `ingest` payload).
    indexed = False
    try:
        rag_service.ingest(settings, request["user_id"], request["content_id"], {
            "text": result["text"], "segments": content.segments, "source_type": content.source_type,
        })
        indexed = True
    except EngineError as err:
        log.warning("Summary done, but indexing for chat failed (%s): %s", err.code, err.message)
    except Exception:  # noqa: BLE001
        log.exception("Summary done, but indexing for chat failed unexpectedly")

    return {
        "indexed": indexed,
        "source_type": content.source_type,
        "source_url": content.source_url,
        "title": content.title,
        "language": language_key,
        "summaries": result["summaries"],
        "truncated": result["truncated"],
        "chunk_count": result["chunk_count"],
        "char_count": len(result["text"]),
        "notes": result["notes"],  # English working notes; reused to write other languages cheaply
        "content_text": result["text"],  # stored by Node for chat (Phase 6/7); capped by SUMMARY_MAX_CHARS
        "segments": content.segments,
    }


def _summarize_language(settings: Settings, request: dict) -> dict:
    """Write the summaries of an existing item in another language.
    payload: {language, notes?} (3 model calls) or {language, text} (full pipeline; for items saved before notes existed)."""
    payload = request.get("payload") or {}
    language_key = _language_key(payload)
    notes, text = payload.get("notes"), payload.get("text")
    if not (isinstance(notes, str) and notes.strip()) and not (isinstance(text, str) and text.strip()):
        raise InvalidInputError("'notes' or 'text' is required")
    llm_service.ensure_ollama_ready(settings)
    if isinstance(notes, str) and notes.strip():
        result = summarizer.summarize_notes(settings, notes, language_key)
    else:
        result = summarizer.summarize_text(settings, text, language_key)
    return {"language": language_key, "summaries": result["summaries"], "notes": result["notes"]}


def _ingest(settings: Settings, request: dict) -> dict:
    return rag_service.ingest(settings, request["user_id"], request["content_id"], request.get("payload") or {})


def _chat(settings: Settings, request: dict) -> dict:
    return rag_service.answer_question(settings, request["user_id"], request["content_id"], request.get("payload") or {})


def _delete_content(settings: Settings, request: dict) -> dict:
    return rag_service.delete_index(settings, request["user_id"], request["content_id"])


# action name -> (handler, requires user_id + content_id)
ACTIONS: dict[str, tuple[Callable[[Settings, dict], dict], bool]] = {
    "health": (_health, False),
    "ping": (_ping, False),
    "summarize": (_summarize, True),
    "summarize_language": (_summarize_language, True),
    "ingest": (_ingest, True),
    "chat": (_chat, True),
    "delete_content": (_delete_content, True),
}


def dispatch(request: dict, settings: Settings) -> dict:
    action = request.get("action")
    if action not in ACTIONS:
        raise InvalidInputError("Unknown action")  # don't echo user input back
    handler, needs_ids = ACTIONS[action]

    if needs_ids:
        # Format check only. Ownership was already enforced by Node before it called us.
        validate_object_id(request.get("user_id"), "user_id")
        validate_object_id(request.get("content_id"), "content_id")

    payload = request.get("payload")
    if payload is not None and not isinstance(payload, dict):
        raise InvalidInputError("'payload' must be an object")
    return handler(settings, request)
