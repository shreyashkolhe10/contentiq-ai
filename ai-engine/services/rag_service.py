"""
Retrieval-Augmented Generation over one content item.

INGEST   text (+ YouTube segments) --split--> chunks --embed (Ollama, nomic-embed-text)--> ChromaDB
CHAT     question --embed--> top-k similar chunks (this user + this content only)
         --> keep chunks above the relevance threshold --> prompt with excerpts + recent history
         --> Ollama answer + the excerpts it was shown as source references

"Not in the content" is handled twice: if no chunk is relevant enough the model is not called at all,
and the prompt tells the model to say so instead of guessing.
"""
import logging
import re

from langchain_core.documents import Document
from langchain_text_splitters import RecursiveCharacterTextSplitter

from config.settings import Settings
from prompts.chat_prompts import CHAT_PROMPT, NOT_FOUND_ANSWER
from services import embedding_service, llm_service
from utils.errors import EmptyContentError, InvalidInputError, LLMGenerationError
from vectorstore import chroma_store

log = logging.getLogger("contentiq.rag")

MAX_QUESTION_CHARS = 1000
MAX_HISTORY_MESSAGES = 6
MAX_HISTORY_CHARS = 600  # per message
SOURCE_TEXT_CHARS = 1500  # show the whole retrieved chunk (chunks are <= RAG_CHUNK_CHARS), so the evidence is visible
_NOT_FOUND_RE = re.compile(r"^\W*i (?:couldn['’]?t|could not|cannot|can['’]?t) find\b", re.IGNORECASE)


# ----------------------------------------------------------------------------- ingestion
def _mmss(seconds: int) -> str:
    h, rem = divmod(int(seconds), 3600)
    m, s = divmod(rem, 60)
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m:02d}:{s:02d}"


def build_chunks(settings: Settings, text: str, segments: list, source_type: str, user_id: str, content_id: str) -> list[Document]:
    splitter = RecursiveCharacterTextSplitter(chunk_size=settings.rag_chunk_chars, chunk_overlap=settings.rag_chunk_overlap)
    pieces: list[tuple[str, int]] = []  # (text, start_seconds or -1)

    if source_type == "youtube" and segments:
        # Group ~60s transcript segments into chunks of about rag_chunk_chars; a chunk keeps the start time
        # of its first segment so answers can link to the right moment in the video.
        current, start, size = [], None, 0
        for seg in segments:
            seg_text = str(seg.get("text", "")).strip()
            if not seg_text:
                continue
            if len(seg_text) > settings.rag_chunk_chars * 2:  # unusually dense segment
                if current:
                    pieces.append((" ".join(current), start))
                    current, start, size = [], None, 0
                pieces.extend((p, int(seg.get("start", 0))) for p in splitter.split_text(seg_text))
                continue
            if current and size + len(seg_text) > settings.rag_chunk_chars:
                pieces.append((" ".join(current), start))
                current, start, size = [], None, 0
            if start is None:
                start = int(seg.get("start", 0))
            current.append(seg_text)
            size += len(seg_text) + 1
        if current:
            pieces.append((" ".join(current), start))
    else:
        pieces = [(p, -1) for p in splitter.split_text(text)]

    docs = []
    for i, (piece, start) in enumerate(p for p in pieces if p[0].strip()):
        docs.append(
            Document(
                page_content=piece,
                metadata={
                    "user_id": user_id,
                    "content_id": content_id,
                    "chunk_index": i,
                    "source_type": source_type,
                    "start_seconds": start,
                },
            )
        )
    return docs


def ingest(settings: Settings, user_id: str, content_id: str, payload: dict) -> dict:
    """Split, embed and store one content item (replacing any earlier index of it)."""
    text = payload.get("text")
    if not isinstance(text, str) or not text.strip():
        raise InvalidInputError("'text' is required to index content")
    segments = payload.get("segments") or []
    if not isinstance(segments, list):
        raise InvalidInputError("'segments' must be a list")
    source_type = payload.get("source_type", "website")
    if source_type not in ("youtube", "website"):
        raise InvalidInputError("Unknown source type")

    docs = build_chunks(settings, text, segments, source_type, user_id, content_id)
    if not docs:
        raise EmptyContentError("There is no text to index")
    llm_service.ensure_ollama_ready(settings, need_embeddings=True)
    embeddings = embedding_service.get_embeddings(settings)
    count = chroma_store.replace_content(settings, embeddings, user_id, content_id, docs)
    log.info("Indexed %d chunks for content %s", count, content_id)
    return {"chunk_count": count}


# ----------------------------------------------------------------------------- chat
def _clean_history(history) -> list[dict]:
    if history is None:
        return []
    if not isinstance(history, list):
        raise InvalidInputError("'history' must be a list")
    cleaned = []
    for m in history[-MAX_HISTORY_MESSAGES:]:
        if not isinstance(m, dict) or m.get("role") not in ("user", "assistant") or not isinstance(m.get("content"), str):
            raise InvalidInputError("Each history item needs a role and content")
        cleaned.append({"role": m["role"], "content": m["content"].strip()[:MAX_HISTORY_CHARS]})
    return cleaned


_REFERENCE_WORDS = {"it", "its", "they", "them", "their", "this", "that", "these", "those", "he", "she", "his", "her", "there", "one", "ones", "former", "latter"}
_FOLLOW_UP_OPENERS = ("and ", "but ", "also ", "so ", "then ", "or ", "what about", "how about", "why is that", "why not", "how so")


def is_follow_up(question: str) -> bool:
    """
    Heuristic: does this question lean on the previous turn ("and how long does it take?")?
    A short question that opens with a connective, or that refers back with a pronoun, does.
    A self-contained short question ("How much do solar systems cost?") does not, so a change of topic
    is never polluted by the previous question.
    """
    words = re.findall(r"[a-z']+", question.lower())
    if not words or len(words) >= 10:
        return False
    if question.lower().lstrip().startswith(_FOLLOW_UP_OPENERS):
        return True
    return any(w in _REFERENCE_WORDS for w in words)


def _retrieval_query(question: str, history: list[dict]) -> str:
    """Follow-ups lack their own context, so retrieve with the previous user question attached."""
    if is_follow_up(question):
        prev = [m["content"] for m in history if m["role"] == "user"]
        if prev:
            return f"{prev[-1]} {question}"
    return question


def _format_history(history: list[dict]) -> str:
    if not history:
        return "(this is the first question)"
    return "\n".join(f"{'User' if m['role'] == 'user' else 'Assistant'}: {m['content']}" for m in history)


def answer_question(settings: Settings, user_id: str, content_id: str, payload: dict) -> dict:
    question = payload.get("question")
    if not isinstance(question, str) or not question.strip() or len(question) > MAX_QUESTION_CHARS:
        raise InvalidInputError(f"'question' must be 1-{MAX_QUESTION_CHARS} characters")
    question = question.strip()
    history = _clean_history(payload.get("history"))

    llm_service.ensure_ollama_ready(settings, need_embeddings=True)  # fail fast with a precise error

    indexed_now = None
    if payload.get("ingest") is not None:  # Node asks for (re)indexing when this content has no index yet
        if not isinstance(payload["ingest"], dict):
            raise InvalidInputError("'ingest' must be an object")
        indexed_now = ingest(settings, user_id, content_id, payload["ingest"])["chunk_count"]
    elif not chroma_store.has_content(settings, user_id, content_id):
        # Never indexed, or indexed with a different embedding model. Searching now would silently return
        # nothing, so tell Node to resend the text and retry once.
        return {"needs_index": True}

    embeddings = embedding_service.get_embeddings(settings)
    hits = chroma_store.search(settings, embeddings, user_id, content_id, _retrieval_query(question, history), settings.rag_top_k)
    relevant = [(d, s) for d, s in hits if s >= settings.rag_min_relevance]
    log.info("Retrieved %d chunk(s), %d above threshold %.2f (best score %.3f)", len(hits), len(relevant),
             settings.rag_min_relevance, hits[0][1] if hits else 0.0)

    if not relevant:  # nothing in the content matches: don't let the model improvise
        return {"answer": NOT_FOUND_ANSWER, "sources": [], "grounded": False, "indexed_now": indexed_now}

    context = "\n\n".join(
        f"[{i}]{' (video time ' + _mmss(d.metadata['start_seconds']) + ')' if d.metadata.get('start_seconds', -1) >= 0 else ''} {d.page_content}"
        for i, (d, _) in enumerate(relevant, 1)
    )
    answer = llm_service.run_prompt(
        settings, CHAT_PROMPT,
        {"language": "English", "context": context, "history": _format_history(history), "question": question},
    )
    if not answer.strip():
        raise LLMGenerationError("The model returned an empty answer")

    if _NOT_FOUND_RE.match(answer):  # the model itself said it isn't there: show no misleading sources
        return {"answer": NOT_FOUND_ANSWER, "sources": [], "grounded": False, "indexed_now": indexed_now}

    sources = [
        {
            "index": i,
            "text": d.page_content[:SOURCE_TEXT_CHARS],
            "chunk_index": int(d.metadata["chunk_index"]),
            "start_seconds": int(d.metadata["start_seconds"]) if d.metadata.get("start_seconds", -1) >= 0 else None,
            "score": round(score, 3),
        }
        for i, (d, score) in enumerate(relevant, 1)
    ]
    return {"answer": answer.strip(), "sources": sources, "grounded": True, "indexed_now": indexed_now}


def delete_index(settings: Settings, user_id: str, content_id: str) -> dict:
    return {"deleted_chunks": chroma_store.delete_content(settings, user_id, content_id)}
