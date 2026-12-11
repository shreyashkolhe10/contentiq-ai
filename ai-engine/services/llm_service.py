"""
Ollama access through LangChain. Every model call in the engine goes through here,
so Ollama-specific failures are translated to typed errors in exactly one place.
"""
import logging

import ollama
from langchain_core.output_parsers import StrOutputParser
from langchain_core.prompts import PromptTemplate
from langchain_ollama import ChatOllama

from config.settings import Settings
from utils.errors import EmbeddingModelNotFoundError, LLMGenerationError, ModelNotFoundError, OllamaUnavailableError

log = logging.getLogger("contentiq.llm")


def _model_matches(requested: str, installed: str) -> bool:
    """'llama3.2:3b' must match exactly; an untagged name like 'llama3.2' matches any tag."""
    if ":" in requested:
        return installed == requested
    return installed.split(":")[0] == requested


def get_ollama_status(settings: Settings) -> dict:
    """Ask Ollama which models are installed. Never raises; problems are reported in the result."""
    status = {
        "ollama_running": False,
        "model": settings.ollama_model,
        "model_available": False,
        "embedding_model": settings.embedding_model,
        "embedding_available": False,
        "ready": False,
        "detail": None,
    }
    try:
        client = ollama.Client(host=settings.ollama_base_url, timeout=5)
        listing = client.list()
    except Exception as exc:  # noqa: BLE001 - any failure here means "not reachable"
        log.warning("Ollama not reachable at %s: %s", settings.ollama_base_url, exc)
        status["detail"] = "Cannot reach Ollama. Start it with `ollama serve` (or open the Ollama app)."
        return status

    status["ollama_running"] = True
    installed = []
    for m in listing["models"] if isinstance(listing, dict) else listing.models:
        name = m.get("model") or m.get("name") if isinstance(m, dict) else (getattr(m, "model", None) or getattr(m, "name", None))
        if name:
            installed.append(name)

    status["model_available"] = any(_model_matches(settings.ollama_model, n) for n in installed)
    status["embedding_available"] = any(_model_matches(settings.embedding_model, n) for n in installed)
    status["ready"] = status["model_available"] and status["embedding_available"]
    if not status["model_available"]:
        status["detail"] = (
            f"Model '{settings.ollama_model}' is not installed. Run: ollama pull {settings.ollama_model}"
        )
    elif not status["embedding_available"]:
        status["detail"] = (
            f"Embedding model '{settings.embedding_model}' is not installed. "
            f"Run: ollama pull {settings.embedding_model}"
        )
    return status


def ensure_ollama_ready(settings: Settings, need_embeddings: bool = False) -> None:
    """Raise a precise error before trying to generate anything (and, for chat/indexing, before embedding)."""
    status = get_ollama_status(settings)
    if not status["ollama_running"]:
        raise OllamaUnavailableError(status["detail"])
    if not status["model_available"]:
        raise ModelNotFoundError(status["detail"])
    if need_embeddings and not status["embedding_available"]:
        raise EmbeddingModelNotFoundError(status["detail"])


def build_llm(settings: Settings, temperature: float | None = None) -> ChatOllama:
    return ChatOllama(
        base_url=settings.ollama_base_url,
        model=settings.ollama_model,
        temperature=settings.ollama_temperature if temperature is None else temperature,
        num_ctx=settings.ollama_num_ctx,
        client_kwargs={"timeout": settings.ollama_timeout_seconds},
    )


def run_prompt(settings: Settings, template: str, variables: dict) -> str:
    """Single call: check Ollama is ready, then run one chain."""
    ensure_ollama_ready(settings)
    return invoke_prompt(build_llm(settings), settings, template, variables)


def invoke_prompt(llm: ChatOllama, settings: Settings, template: str, variables: dict) -> str:
    """Run the LangChain chain `PromptTemplate | ChatOllama | StrOutputParser`; return plain text.
    Multi-step jobs call ensure_ollama_ready() once, then this repeatedly with one shared `llm`."""
    chain = PromptTemplate.from_template(template) | llm | StrOutputParser()
    try:
        return chain.invoke(variables).strip()
    except Exception as exc:  # noqa: BLE001 - translate any provider failure
        log.exception("LLM invocation failed")
        name, text = type(exc).__name__.lower(), str(exc).lower()
        if "timeout" in name or "timed out" in text:
            raise LLMGenerationError("The model took too long to respond. Try a shorter input.") from exc
        if "connect" in name or "connection" in text:
            raise OllamaUnavailableError("Lost connection to Ollama while generating.") from exc
        if "not found" in text:
            raise ModelNotFoundError(
                f"Model '{settings.ollama_model}' not found. Run: ollama pull {settings.ollama_model}"
            ) from exc
        raise LLMGenerationError("The model failed to generate a response.") from exc
