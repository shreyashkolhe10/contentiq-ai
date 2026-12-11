"""
All configuration comes from ai-engine/.env (or real environment variables).
Nothing about the model, embeddings or storage is hardcoded.
"""
import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

from utils.errors import ConfigurationError

ENGINE_DIR = Path(__file__).resolve().parent.parent

# Load .env from the engine folder, not the current directory:
# Node may start this process from anywhere.
load_dotenv(ENGINE_DIR / ".env")

REQUIRED = ("OLLAMA_MODEL", "EMBEDDING_MODEL", "CHROMA_PERSIST_DIRECTORY")


@dataclass(frozen=True)
class Settings:
    ollama_model: str
    embedding_model: str
    chroma_persist_directory: Path
    ollama_base_url: str
    ollama_temperature: float
    ollama_num_ctx: int
    ollama_timeout_seconds: float
    summary_chunk_chars: int
    rag_chunk_chars: int
    rag_chunk_overlap: int
    rag_top_k: int
    rag_min_relevance: float
    summary_max_chars: int
    log_level: str


def _number(name: str, default: str, cast):
    raw = os.getenv(name, default)
    try:
        return cast(raw)
    except ValueError:
        raise ConfigurationError(f"Environment variable {name} must be a number, got '{raw}'") from None


def _check_summary_limits(chunk: int, maximum: int) -> None:
    if not 1000 <= chunk <= 12000:
        raise ConfigurationError("SUMMARY_CHUNK_CHARS must be between 1000 and 12000")
    if maximum < chunk:
        raise ConfigurationError("SUMMARY_MAX_CHARS must be at least SUMMARY_CHUNK_CHARS")


def _check_rag_limits(s: Settings) -> None:
    if not 300 <= s.rag_chunk_chars <= 3000:
        raise ConfigurationError("RAG_CHUNK_CHARS must be between 300 and 3000")
    if not 0 <= s.rag_chunk_overlap < s.rag_chunk_chars // 2:
        raise ConfigurationError("RAG_CHUNK_OVERLAP must be at least 0 and under half of RAG_CHUNK_CHARS")
    if not 1 <= s.rag_top_k <= 8:
        raise ConfigurationError("RAG_TOP_K must be between 1 and 8")
    if not 0 <= s.rag_min_relevance < 1:
        raise ConfigurationError("RAG_MIN_RELEVANCE must be between 0 and 1")


@lru_cache
def get_settings() -> Settings:
    missing = [name for name in REQUIRED if not os.getenv(name)]
    if missing:
        raise ConfigurationError(
            f"Missing required setting(s) in ai-engine/.env: {', '.join(missing)}"
        )

    persist = Path(os.environ["CHROMA_PERSIST_DIRECTORY"]).expanduser()
    if not persist.is_absolute():
        persist = (ENGINE_DIR / persist).resolve()

    settings = Settings(
        ollama_model=os.environ["OLLAMA_MODEL"].strip(),
        embedding_model=os.environ["EMBEDDING_MODEL"].strip(),  # an OLLAMA model name, e.g. nomic-embed-text
        chroma_persist_directory=persist,
        ollama_base_url=os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434").strip(),
        ollama_temperature=_number("OLLAMA_TEMPERATURE", "0.2", float),
        ollama_num_ctx=_number("OLLAMA_NUM_CTX", "4096", int),
        ollama_timeout_seconds=_number("OLLAMA_TIMEOUT_SECONDS", "120", float),
        summary_chunk_chars=_number("SUMMARY_CHUNK_CHARS", "6000", int),
        rag_chunk_chars=_number("RAG_CHUNK_CHARS", "1000", int),
        rag_chunk_overlap=_number("RAG_CHUNK_OVERLAP", "150", int),
        rag_top_k=_number("RAG_TOP_K", "4", int),
        rag_min_relevance=_number("RAG_MIN_RELEVANCE", "0.5", float),
        summary_max_chars=_number("SUMMARY_MAX_CHARS", "120000", int),
        log_level=os.getenv("LOG_LEVEL", "INFO").upper(),
    )
    _check_summary_limits(settings.summary_chunk_chars, settings.summary_max_chars)
    _check_rag_limits(settings)
    return settings
