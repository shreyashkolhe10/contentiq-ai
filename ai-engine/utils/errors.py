"""
Typed errors. Each carries a stable `code` that Node maps to a user-friendly message,
and a `message` that is safe to log. Internal details (tracebacks, paths) never go in `message`.
"""


class EngineError(Exception):
    code = "INTERNAL_ERROR"

    def __init__(self, message: str):
        super().__init__(message)
        self.message = message


class ConfigurationError(EngineError):
    code = "CONFIG_ERROR"


class InvalidInputError(EngineError):
    code = "INVALID_INPUT"


class InvalidURLError(EngineError):
    code = "INVALID_URL"


class OllamaUnavailableError(EngineError):
    code = "OLLAMA_UNAVAILABLE"


class ModelNotFoundError(EngineError):
    code = "MODEL_NOT_FOUND"


class LLMGenerationError(EngineError):
    code = "LLM_GENERATION_FAILED"


# Raised by later phases (declared here so the error vocabulary is fixed from the start).
class ContentExtractionError(EngineError):
    code = "EXTRACTION_FAILED"


class TranscriptUnavailableError(EngineError):
    code = "TRANSCRIPT_UNAVAILABLE"


class EmptyContentError(EngineError):
    code = "EMPTY_CONTENT"


class EmbeddingModelError(EngineError):
    code = "EMBEDDING_FAILED"


class VectorStoreError(EngineError):
    code = "VECTOR_STORE_ERROR"


class EmbeddingModelNotFoundError(EmbeddingModelError):
    """The Ollama embedding model is not installed (distinct message, same code family)."""
    code = "EMBEDDING_MODEL_NOT_FOUND"


class LanguageNotSupportedError(EngineError):
    """The model answered in the wrong language/script even after one retry."""
    code = "LANGUAGE_NOT_SUPPORTED"
