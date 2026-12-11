"""
ChromaDB storage via langchain-chroma.

One collection holds every user's chunks. Isolation comes from metadata: EVERY read and delete goes
through `content_filter(user_id, content_id)`, and results are re-checked after retrieval (defence in
depth). Node decides the ids after authenticating the user and verifying ownership.

One embedding model per collection: the collection name is derived from EMBEDDING_MODEL, so changing the
model starts a fresh, empty collection instead of mixing vectors from two models (which would silently
return garbage). Content that is not in the current collection reports `has_content() == False` and is
re-indexed on demand. Every chunk also records which model embedded it.

Cross-process safety: Node may run several engine processes at once and Chroma's on-disk store is not
designed for concurrent writers from different processes, so every touch of the store happens under a
file lock. The lock is only held for the store operation, never while the LLM is generating.
"""
import logging
import re
from contextlib import contextmanager

from filelock import FileLock, Timeout
from langchain_core.documents import Document

from config.settings import Settings
from utils.errors import EngineError, VectorStoreError

log = logging.getLogger("contentiq.chroma")

COLLECTION_PREFIX = "contentiq_chunks"
LOCK_TIMEOUT_SECONDS = 120


def collection_name(embedding_model: str) -> str:
    """'nomic-embed-text:latest' -> 'contentiq_chunks__nomic-embed-text-latest' (valid Chroma name, <= 512 chars)."""
    safe = re.sub(r"[^A-Za-z0-9._-]+", "-", embedding_model.strip()).strip("-._")[:200] or "default"
    return f"{COLLECTION_PREFIX}__{safe}"


def content_filter(user_id: str, content_id: str) -> dict:
    return {"$and": [{"user_id": user_id}, {"content_id": content_id}]}


@contextmanager
def _locked_store(settings: Settings, embeddings=None):
    """Open the store under the cross-process lock; translate any Chroma failure to VectorStoreError."""
    from langchain_chroma import Chroma

    directory = settings.chroma_persist_directory
    directory.mkdir(parents=True, exist_ok=True)
    try:
        with FileLock(str(directory / ".contentiq.lock"), timeout=LOCK_TIMEOUT_SECONDS):
            try:
                kwargs = dict(
                    collection_name=collection_name(settings.embedding_model),
                    embedding_function=embeddings,
                    persist_directory=str(directory),
                )
                try:  # cosine distance so relevance = cosine similarity (embeddings are normalised)
                    store = Chroma(collection_configuration={"hnsw": {"space": "cosine"}}, **kwargs)
                except TypeError:  # older langchain-chroma / chromadb
                    store = Chroma(collection_metadata={"hnsw:space": "cosine"}, **kwargs)
                yield store
            except EngineError:
                raise
            except Exception as exc:  # noqa: BLE001
                log.exception("ChromaDB operation failed")
                raise VectorStoreError("Could not read or write the search index") from exc
    except Timeout as exc:
        raise VectorStoreError("The search index is busy. Please try again") from exc


def has_content(settings: Settings, user_id: str, content_id: str) -> bool:
    """Is this content item indexed in the collection of the CURRENT embedding model?"""
    with _locked_store(settings, None) as store:
        return bool(store.get(where=content_filter(user_id, content_id), limit=1, include=[])["ids"])


def replace_content(settings: Settings, embeddings, user_id: str, content_id: str, docs: list[Document]) -> int:
    """Store the chunks of one content item, replacing anything previously stored for it."""
    where = content_filter(user_id, content_id)
    with _locked_store(settings, embeddings) as store:
        existing = store.get(where=where, include=[])["ids"]
        if existing:
            store.delete(ids=existing)
        for d in docs:
            d.metadata["embedding_model"] = settings.embedding_model
        ids = [f"{content_id}:{d.metadata['chunk_index']}" for d in docs]
        store.add_documents(docs, ids=ids)
    return len(docs)


def search(settings: Settings, embeddings, user_id: str, content_id: str, query: str, k: int):
    """Top-k (Document, relevance 0..1) for ONE user's ONE content item, best first."""
    with _locked_store(settings, embeddings) as store:
        found = store.similarity_search_with_relevance_scores(query, k=k, filter=content_filter(user_id, content_id))
    safe = []
    for doc, score in found:
        if doc.metadata.get("user_id") != user_id or doc.metadata.get("content_id") != content_id:
            log.error("Dropped a chunk that does not belong to the requested user/content")  # should never happen
            continue
        safe.append((doc, float(score)))
    return sorted(safe, key=lambda pair: pair[1], reverse=True)


def delete_content(settings: Settings, user_id: str, content_id: str) -> int:
    """
    Remove all chunks of one content item from EVERY contentiq collection (including ones created for
    an embedding model that is no longer configured), so deleting an item never leaves vectors behind.
    Needs no embedding model.
    """
    import chromadb

    directory = settings.chroma_persist_directory
    directory.mkdir(parents=True, exist_ok=True)
    where = content_filter(user_id, content_id)
    removed = 0
    try:
        with FileLock(str(directory / ".contentiq.lock"), timeout=LOCK_TIMEOUT_SECONDS):
            try:
                client = chromadb.PersistentClient(path=str(directory))
                for entry in client.list_collections():
                    name = entry if isinstance(entry, str) else entry.name  # chromadb >= 0.6 returns names
                    if not name.startswith(COLLECTION_PREFIX):
                        continue
                    col = client.get_collection(name)
                    ids = col.get(where=where, include=[])["ids"]
                    if ids:
                        col.delete(ids=ids)
                        removed += len(ids)
            except Exception as exc:  # noqa: BLE001
                log.exception("ChromaDB delete failed")
                raise VectorStoreError("Could not delete the search index") from exc
    except Timeout as exc:
        raise VectorStoreError("The search index is busy. Please try again") from exc
    return removed
