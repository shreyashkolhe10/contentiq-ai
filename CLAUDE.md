# ContentIQ: standing rules (from the project owner)

Read this before changing anything.

## Architecture (final, do not change)
React (Vite) + Node/Express + MongoDB + Python (Conda) + LangChain + Ollama + ChromaDB.
Exactly TWO backend services: Node/Express (auth, JWT, MongoDB, summaries, routes) and a Python
LangChain AI engine (extraction, summarization, embeddings, ChromaDB, RAG).

- The Python engine is a FastAPI service (`ai-engine/server.py`, run with uvicorn on 127.0.0.1:8000). Owner
  changed this from the original spawn()/stdio design. No Flask/Django; no other Python HTTP surface.
- Node calls Python only via `POST {AI_ENGINE_URL}/run` (JSON in, one `{success,data|error}` JSON out) with the
  shared secret in the `X-Engine-Token` header (`AI_ENGINE_TOKEN`, identical in both .env files). The engine
  must stay bound to localhost and must reject calls without the token. Logs stay in the engine console.
- Node authenticates the user and checks content ownership BEFORE calling Python, and sets
  `user_id` and `content_id` itself. Python never trusts ids from the frontend.
- Never expose internal errors or config to frontend users (map engine error codes to friendly messages).
- Python env is managed with Conda (`conda create -n contentiq python=3.11 -y`). Model: `llama3.2:3b`,
  configured via ai-engine/.env (`OLLAMA_MODEL`, `EMBEDDING_MODEL`, `CHROMA_PERSIST_DIRECTORY`).
- Separate .env files: backend/.env (PORT, MONGO_URI, JWT_SECRET, AI_ENGINE_URL, AI_ENGINE_TOKEN) and ai-engine/.env.
- No mock responses, hardcoded summaries, or simulated RAG. Real embeddings + ChromaDB retrieval.
- .env files, conda env files, ChromaDB data and temp files stay in .gitignore.

## Phases (build ONE at a time; explain important files/commands; wait for the owner's confirmation)
1. React frontend + Node/Express backend  (done)
2. MongoDB + JWT authentication           (done)
3. Conda env + Python LangChain AI engine (done)
4. Node <-> Python integration (spawn(), later FastAPI)  (done)
5. YouTube + website summarization  (done)
6. Embeddings, ChromaDB, RAG  (done)
7. Conversational chat, chat history, source references  (done)
8. Multilingual summaries, PDF export, YouTube timestamps  (done)
9. Full testing and fixes

## Conventions established so far
- Controllers must call the engine through `runContentAction()` (services/contentAccess.js) so ownership is
  always checked first; never pass ids from req.body/req.params straight to `runEngine`.
- New engine capabilities = new entry in `ai-engine/services/actions.py` ACTIONS + new codes in
  `ai-engine/utils/errors.py` AND `backend/src/utils/aiErrors.js`.
- User-facing error text lives in `backend/src/utils/aiErrors.js`; raw engine messages are only logged.
- Summary documents are created as status 'processing' first (so the engine gets a real content id),
  then set to 'ready'; on failure the placeholder is deleted. Every list/count query filters status 'ready'.
- Extracted text (`contentText`) and YouTube `segments` ([{start, text}] per ~60s) are stored on the Summary
  (select:false) for Phase 6 ingestion and Phase 8 timestamp links. Deleting a summary must also delete its
  Chroma vectors and chat history once those exist (Phase 6/7).
- The website loader relies on unstructured's safe_http (blocks private IPs, checks redirects). Keep
  `unstructured>=0.27.39`.
- RAG isolation: every Chroma read/delete is filtered by BOTH user_id and content_id (chroma_store.content_filter)
  and results are re-checked; Node supplies both ids after verifying ownership. Never add a query path without it.
- All Chroma access goes through a file lock (filelock) because the engine serves several requests at once (threadpool).
- Chat history sent to the model is loaded from MongoDB in chatController, never taken from the request body.
- Messages are saved only after a successful answer. Deleting a summary deletes its chat messages and vectors.
- Embeddings: Ollama only (`nomic-embed-text`, via langchain_ollama). NO Hugging Face / sentence-transformers. Same model for
  ingest and search; Chroma collection name includes the model, so models are never mixed (owner requirement).
- Languages: MAP/CONDENSE are always English; notes are stored (Summary.summarySource); Hindi/Marathi = REDUCE only.
- FastAPI switch was tested against a fake Ollama (ping/health/auth/timeout/unreachable paths) but not real summarize/chat.
- Not yet verified against the real Ollama models (llama3.2:3b, nomic-embed-text) and real MongoDB (tests used a fake Ollama server,
  incl. its /api/embed endpoint, and an in-memory DB stand-in): check these first if something misbehaves on the owner's machine.
