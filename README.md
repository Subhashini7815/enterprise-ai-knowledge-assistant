# Enterprise AI Knowledge Assistant (RAG)

Portfolio-grade starter project for a fresher: upload company PDFs/DOCX/TXT, ask questions, retrieve relevant passages from ChromaDB, and generate grounded answers with source citations.

## Stack
React + Vite | Python + FastAPI | SQLAlchemy (SQLite default / PostgreSQL configurable) | ChromaDB | Sentence Transformers | Ollama LLM | JWT

## Run
1. Install Python 3.11+, Node 18+, and Ollama.
2. Backend:
   ```bash
   cd backend
   python -m venv .venv
   # Windows: .venv\Scripts\activate
   # macOS/Linux: source .venv/bin/activate
   pip install -r requirements.txt
   # copy .env.example to .env
   ollama pull llama3.2
   uvicorn app.main:app --reload
   ```
3. Frontend in another terminal:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
4. Open http://localhost:5173, register, upload a document, and ask a question.
5. API documentation: http://localhost:8000/docs

The first run downloads the Sentence Transformers embedding model. Ollama must be running locally for answers.

## Environment
See `backend/.env.example`. Replace `SECRET_KEY` before deployment. Set `DATABASE_URL` to a PostgreSQL URL to use PostgreSQL.

## RAG pipeline
Extract text -> split into overlapping chunks -> create embeddings -> store vectors + metadata -> retrieve top-k relevant chunks -> pass context to LLM -> return answer + source names.

## API
`POST /api/auth/register`, `POST /api/auth/login`, `GET /api/documents`, `POST /api/documents/upload`, `DELETE /api/documents/{id}`, `POST /api/chat`, `GET /api/chat/history`, `POST /api/feedback`.

## Production improvements to discuss in interviews
Add SSO/OIDC, malware scanning, rate limiting, audit logs, background ingestion workers, OCR for scanned PDFs, evaluation datasets, monitoring, encrypted backups, and stronger tenant isolation. This is a learning/portfolio implementation, not a certified production deployment.
