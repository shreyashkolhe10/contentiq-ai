"""
Embeddings from a locally hosted Ollama model (default: nomic-embed-text). No Hugging Face, no download
from the internet at run time: `ollama pull nomic-embed-text` once and everything stays on this machine.

The SAME model must embed documents (ingest) and questions (search). That is guaranteed because both go
through `get_embeddings(settings)`, and ChromaDB keeps one collection per embedding model (see
vectorstore/chroma_store.py), so vectors from different models can never be compared with each other.
"""
import logging

from langchain_core.embeddings import Embeddings

from config.settings import Settings
from utils.errors import EmbeddingModelError

log = logging.getLogger("contentiq.embeddings")

# nomic-embed-text is trained with task prefixes; using them noticeably improves retrieval.
_NOMIC_DOCUMENT_PREFIX = "search_document: "
_NOMIC_QUERY_PREFIX = "search_query: "


class OllamaEmbeddingsWithTaskPrefix(Embeddings):
    """Wraps langchain_ollama.OllamaEmbeddings; adds nomic's document/query prefixes when needed."""

    def __init__(self, inner, use_prefixes: bool):
        self._inner = inner
        self._use_prefixes = use_prefixes

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        if self._use_prefixes:
            texts = [_NOMIC_DOCUMENT_PREFIX + t for t in texts]
        return self._guard(self._inner.embed_documents, texts)

    def embed_query(self, text: str) -> list[float]:
        if self._use_prefixes:
            text = _NOMIC_QUERY_PREFIX + text
        return self._guard(self._inner.embed_query, text)

    @staticmethod
    def _guard(fn, arg):
        try:
            return fn(arg)
        except Exception as exc:  # noqa: BLE001 - translate any provider failure in one place
            log.exception("Ollama embedding call failed")
            text = str(exc).lower()
            if "not found" in text:
                raise EmbeddingModelError(
                    "The embedding model is not installed in Ollama. Run: ollama pull nomic-embed-text"
                ) from exc
            raise EmbeddingModelError("Could not create embeddings. Is Ollama running?") from exc


def uses_nomic_prefixes(model: str) -> bool:
    return model.split(":")[0].lower().startswith("nomic-embed-text")


def get_embeddings(settings: Settings) -> Embeddings:
    """Return a LangChain Embeddings object. Tests replace this function with a fake."""
    try:
        from langchain_ollama import OllamaEmbeddings

        inner = OllamaEmbeddings(model=settings.embedding_model, base_url=settings.ollama_base_url)
    except Exception as exc:  # noqa: BLE001 - missing package, bad config
        log.exception("Could not create the Ollama embeddings client")
        raise EmbeddingModelError("The embedding client could not be created") from exc
    return OllamaEmbeddingsWithTaskPrefix(inner, uses_nomic_prefixes(settings.embedding_model))
