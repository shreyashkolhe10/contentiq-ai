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

AI engine  Requires Anaconda/Miniconda and Ollama:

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

