# ContentIQ – AI-Powered Content Intelligence Platform

Summarize YouTube videos and websites, chat with the content (RAG), and manage a personal library of summaries.

## Architecture

```
┌────────────────┐  REST/JSON   ┌───────────────────────┐   HTTP    ┌─────────────────────────────┐
│ React (Vite)   │ ───────────► │ Node.js / Express     │ ────────► │ Python AI engine (FastAPI)  │
│ :5173          │  JWT bearer  │ :5000                 │ JSON +    │ :8000, localhost only       │
│ Tailwind,      │              │ auth, users,          │ X-Engine- │ LangChain, extraction,      │
│ Router, Axios  │              │ summaries, chats      │ Token     │ embeddings, RAG             │
└────────────────┘              └──────────┬────────────┘           └───────┬──────────────┬──────┘
                                           │                          ┌─────▼────┐   ┌─────▼─────┐
                                     ┌─────▼─────┐                    │ ChromaDB │   │ Ollama    │
                                     │ MongoDB   │                    │ vectors  │   │ llama3.2  │
                                     └───────────┘                    └──────────┘   └───────────┘
```

Only two backend services. The Python engine is a small internal FastAPI server (`ai-engine/server.py`):
Node calls `POST /run` with one JSON request and gets one JSON reply. It listens on 127.0.0.1 only and
rejects any call without the shared `AI_ENGINE_TOKEN`. See the protocol at the top of `ai-engine/server.py`.

Security model
- Node authenticates the user and checks content ownership, then sets `user_id` / `content_id` itself.
  Python never trusts ids that came from the frontend.
- Every Mongo document carries `userId`; every Chroma record carries `userId` + `contentId`.
- Engine errors carry a stable code; Node maps them to friendly messages and never forwards internals.

## Folder structure

```
contentiq/
├── frontend/      React app
├── backend/       Node/Express (routes, controllers, services, models, middleware)
└── ai-engine/     Python + LangChain
    ├── server.py               FastAPI entry point (POST /run, GET /health)
    ├── config/settings.py      reads ai-engine/.env
    ├── services/               actions.py (dispatcher), llm_service.py (Ollama) ; later: summarizer, embedding_service, rag_service
    ├── loaders/                (Phase 5) youtube_loader, website_loader
    ├── prompts/                (Phase 5/7) summary_prompts, chat_prompts
    ├── vectorstore/            (Phase 6) chroma_store
    └── utils/                  validators.py, errors.py
```

## Setup

Prerequisites: Node 18+, MongoDB running locally (or an Atlas URI), and for the AI engine Anaconda/Miniconda and Ollama.

```bash
# Backend
cd backend
cp .env.example .env      # set MONGO_URI and JWT_SECRET
npm install
npm run dev               # http://localhost:5000/api/health

# Frontend (new terminal)
cd frontend
cp .env.example .env
npm install
npm run dev               # http://localhost:5173
```

AI engine (Phase 3). Requires Anaconda/Miniconda and Ollama:

```bash
ollama pull llama3.2:3b                       # chat/summary model (one-time)
ollama pull nomic-embed-text                  # embedding model for search/RAG (one-time)

conda create -n contentiq python=3.11 -y
conda activate contentiq
cd ai-engine
pip install -r requirements.txt               # or: conda env create -f environment.yml
cp .env.example .env                          # model + embedding + Chroma settings + AI_ENGINE_TOKEN

# start the engine (leave it running in its own terminal; Ollama must be running too):
uvicorn server:app --host 127.0.0.1 --port 8000

# try it (second terminal; use the token from ai-engine/.env):
curl -H "X-Engine-Token: <token>" http://127.0.0.1:8000/health
curl -H "X-Engine-Token: <token>" http://127.0.0.1:8000/run -d '{"action": "ping", "payload": {"prompt": "Say hi"}}'
```

Generate the token once and put the SAME value in `ai-engine/.env` and `backend/.env` (`AI_ENGINE_TOKEN`):
`python -c "import secrets; print(secrets.token_urlsafe(32))"`.

### Connecting Node to the engine (Phase 4)

Start the engine (above), then the backend. `backend/.env` needs `AI_ENGINE_URL` (default
`http://127.0.0.1:8000`) and the matching `AI_ENGINE_TOKEN`. Open the dashboard: the badge should say "AI ready".
If the engine is stopped, users see "The AI engine is not running" and the backend log says why.

Server-side bridge: `backend/src/services/aiEngine.js` (HTTP call, timeout, validation, error mapping) and
`backend/src/services/contentAccess.js` (ownership check, then engine call with verified ids).

### Using summaries (Phase 5)

Dashboard → **New Summary** → paste a YouTube link (the video needs captions) or a web page → Summarize.
All three formats (short, detailed, bullets) are generated in one run, so switching tabs is instant.

- Long content is summarized in chunks (map-reduce). Text beyond `SUMMARY_MAX_CHARS` (default 120,000
  characters) is cut off and the page shows a notice. Expect minutes, not seconds, for long videos on a CPU.
- Not supported: videos without captions, private/age-restricted videos, PDFs and JavaScript-only pages.
- Website fetching refuses private-network addresses (localhost, 192.168.x.x, cloud metadata) and checks every redirect.
- Telemetry from third-party libraries is switched off in `ai-engine/server.py`.

### Chat with your content (Phases 6 and 7)

Open any summary and ask questions in the chat panel. How it works:

1. When a summary is created, the extracted text is split into ~1000-character chunks (YouTube: grouped by
   transcript time so each chunk knows its start time), embedded by Ollama with the model in
   `EMBEDDING_MODEL` (default `nomic-embed-text`), and stored in ChromaDB (`CHROMA_PERSIST_DIRECTORY`). If indexing fails then, the first
   chat message indexes the content instead.
2. Each question is embedded and the most similar chunks of THAT content (for THAT user) are retrieved.
   Chunks below `RAG_MIN_RELEVANCE` count as "not in the content": the model isn't even called.
3. Otherwise Ollama answers from the retrieved excerpts only. The excerpts it was shown appear under the
   answer as sources; YouTube sources link to the video at that moment.
4. Conversations are saved per content item (MongoDB) and listed under Chat History. The last 6 messages are
   sent to the model for follow-up questions, always read from the database, never from the browser.

Embeddings are local too: Ollama serves `nomic-embed-text`, so nothing is downloaded from Hugging Face. The same
model embeds the content and your questions. ChromaDB keeps one collection per embedding model
(`contentiq_chunks__<model>`), so vectors from different models are never mixed. If you change
`EMBEDDING_MODEL`, existing items are re-indexed automatically on their next chat message; deleting an item removes
its vectors from every collection.

Tuning (`ai-engine/.env`): `RAG_MIN_RELEVANCE` (default 0.5 for nomic-embed-text; raise if answers drift off-topic, lower if good questions are
refused), `RAG_TOP_K`, `RAG_CHUNK_CHARS`. Changing chunk settings only affects content indexed afterwards.

### Languages, downloads, timestamps (Phase 8)

- In a summary, pick English / हिन्दी / मराठी. Hindi and Marathi are written on demand ("Generate ... summary") from the
  stored English notes (3 model calls) and saved, so each is generated once. The model's answer is checked for
  Devanagari script and retried once; if it still fails you get a friendly error.
  **Quality note:** `llama3.2:3b` officially supports Hindi but not Marathi, so Marathi may be poor. A larger model
  (set `OLLAMA_MODEL`) helps.
- TXT and PDF downloads (summary page and Library). PDFs embed Noto Sans fonts, so Devanagari renders on any machine.
- YouTube answers show timestamp chips (e.g. 5:00) that open the video at that moment.

## Phase status

- [x] Phase 1 – React frontend + Node/Express backend
- [x] Phase 2 – MongoDB + JWT authentication
- [x] Phase 3 – Conda env + Python LangChain AI engine
- [x] Phase 4 – Node ↔ Python integration (originally `child_process.spawn()`, now a local FastAPI service)
- [x] Phase 5 – YouTube + website summarization
- [x] Phase 6 – Embeddings, ChromaDB, RAG
- [x] Phase 7 – Chat, chat history, source references
- [x] Phase 8 – Multilingual (Hindi/Marathi), TXT/PDF export, YouTube timestamps
- [ ] Phase 9 – Full testing and fixes
