"""
ContentIQ AI engine: FastAPI server called by the Node.js backend.

Start it (from ai-engine/, with the Conda env active):
  uvicorn server:app --host 127.0.0.1 --port 8000

PROTOCOL (same JSON shapes the old stdin/stdout version used)
  POST /run     header  X-Engine-Token: <AI_ENGINE_TOKEN>
                body    {"action": "ping", "user_id": "<24-hex>", "content_id": "<24-hex>", "payload": {...}}
                reply   200 {"success": true,  "data": {...}}
                        200 {"success": false, "error": {"code": "...", "message": "..."}}
                        401 {"success": false, "error": {"code": "UNAUTHORIZED", ...}}   bad / missing token
  GET  /health  same header; reports whether Ollama and the models are ready.

SECURITY
  - This server is internal. Only the Node backend may call it: bind it to 127.0.0.1 and keep
    AI_ENGINE_TOKEN secret. Without the token anyone who could reach the port could send any
    user_id / content_id, so the token check is what keeps "Node decides who the user is" true.
  - user_id / content_id are set by Node after it authenticates the user and checks ownership.
    The engine only checks their format.
  - Error messages sent back are the safe `EngineError.message`; tracebacks go to the log only.
"""
import hmac
import json
import logging
import os
import sys
from contextlib import asynccontextmanager
from pathlib import Path

# Make sibling packages importable no matter which directory the server is started from.
sys.path.insert(0, str(Path(__file__).resolve().parent))

# Keep third-party banners out of the logs and switch off usage telemetry: no content or
# usage data should leave the machine except the pages/videos the user asked us to read.
os.environ.setdefault("UNSTRUCTURED_DISABLE_NOTICE", "1")
os.environ.setdefault("DO_NOT_TRACK", "1")            # unstructured
os.environ.setdefault("SCARF_NO_ANALYTICS", "true")   # unstructured
os.environ.setdefault("ANONYMIZED_TELEMETRY", "False")  # chromadb

from fastapi import FastAPI, Request  # noqa: E402
from fastapi.concurrency import run_in_threadpool  # noqa: E402
from fastapi.responses import JSONResponse  # noqa: E402

from config.settings import ENGINE_DIR, get_settings  # noqa: E402  (also loads ai-engine/.env)
from services import llm_service  # noqa: E402
from services.actions import dispatch  # noqa: E402
from utils.errors import ConfigurationError, EngineError, InvalidInputError  # noqa: E402

MAX_INPUT_BYTES = 5 * 1024 * 1024  # long documents arrive here; refuse anything absurd
TOKEN_HEADER = "x-engine-token"

log = logging.getLogger("contentiq.server")


def _engine_token() -> str:
    token = os.getenv("AI_ENGINE_TOKEN", "").strip()
    if len(token) < 16:
        raise ConfigurationError("AI_ENGINE_TOKEN must be set in ai-engine/.env (at least 16 characters)")
    return token


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Fail fast with a clear message instead of answering every request with CONFIG_ERROR.
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    settings = get_settings()
    logging.getLogger().setLevel(settings.log_level)
    _engine_token()
    log.info("ContentIQ AI engine ready (model=%s, embeddings=%s, dir=%s)",
             settings.ollama_model, settings.embedding_model, ENGINE_DIR)
    yield


# No docs/OpenAPI pages: this is an internal service and should not advertise its surface.
app = FastAPI(title="ContentIQ AI engine", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)


def _reply(status: int, body: dict) -> JSONResponse:
    # ensure_ascii=True keeps the body pure ASCII; Node's JSON.parse restores Hindi/Marathi text.
    return JSONResponse(status_code=status, content=json.loads(json.dumps(body, ensure_ascii=True)))


def _error(status: int, code: str, message: str) -> JSONResponse:
    return _reply(status, {"success": False, "error": {"code": code, "message": message}})


def _authorized(request: Request) -> bool:
    supplied = request.headers.get(TOKEN_HEADER, "")
    return hmac.compare_digest(supplied.encode("utf-8"), _engine_token().encode("utf-8"))


async def _read_json(request: Request) -> dict:
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > MAX_INPUT_BYTES:
        raise InvalidInputError("Input is too large")
    raw = b""
    async for chunk in request.stream():  # also enforces the limit when Content-Length is missing or wrong
        raw += chunk
        if len(raw) > MAX_INPUT_BYTES:
            raise InvalidInputError("Input is too large")
    try:
        body = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        raise InvalidInputError("Input must be a single valid JSON object") from None
    if not isinstance(body, dict):
        raise InvalidInputError("Input must be a JSON object")
    return body


@app.post("/run")
async def run(request: Request) -> JSONResponse:
    if not _authorized(request):
        log.warning("Rejected a request with a missing or wrong engine token")
        return _error(401, "UNAUTHORIZED", "Unauthorized")
    try:
        body = await _read_json(request)
        settings = get_settings()
        # dispatch() is blocking (model calls, network, ChromaDB), so keep it off the event loop.
        data = await run_in_threadpool(dispatch, body, settings)
    except EngineError as err:
        log.warning("%s: %s", err.code, err.message)
        return _error(200, err.code, err.message)
    except Exception:  # noqa: BLE001 - last line of defence
        # Full traceback to the log for developers; the caller only sees a generic message.
        log.exception("Unexpected engine failure")
        return _error(500, "INTERNAL_ERROR", "The AI engine hit an unexpected error.")
    return _reply(200, {"success": True, "data": data})


@app.get("/health")
async def health(request: Request) -> JSONResponse:
    if not _authorized(request):
        return _error(401, "UNAUTHORIZED", "Unauthorized")
    status = await run_in_threadpool(llm_service.get_ollama_status, get_settings())
    return _reply(200, {"success": True, "data": status})
