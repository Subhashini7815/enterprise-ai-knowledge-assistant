import uuid
from pathlib import Path
from fastapi import FastAPI, Depends, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, EmailStr, Field
from typing import List
from sqlalchemy.orm import Session
from sqlalchemy import select
from app.database import Base, engine, get_db
from app.models import User, Document, ChatMessage, Feedback
from app.security import hash_password, verify_password, make_token, current_user
from app.rag import index_file, retrieve, answer_question, delete_vectors
from app.config import settings
from fastapi.security import OAuth2PasswordRequestForm

Base.metadata.create_all(bind=engine)
UPLOADS = Path("uploads"); UPLOADS.mkdir(exist_ok=True)
ALLOWED = {".pdf", ".docx", ".txt"}
app = FastAPI(title="Enterprise AI Knowledge Assistant", version="1.0")
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173"],
    allow_credentials=True, allow_methods=["*"], allow_headers=["*"])

class Credentials(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)

class MultipleQuestions(BaseModel):
    questions: List[str] = Field(min_length=1, max_length=10)
    
class FeedbackIn(BaseModel):
    message_id: int
    rating: int = Field(ge=1, le=5)
    comment: str | None = Field(default=None, max_length=1000)

@app.get("/")
def root():
    return {"status": "running", "docs": "/docs"}

@app.post("/api/auth/register")
def register(data: Credentials, db: Session = Depends(get_db)):
    email = data.email.lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(409, "Email already registered")
    user = User(email=email, password_hash=hash_password(data.password))
    db.add(user); db.commit(); db.refresh(user)
    return {"access_token": make_token(user.id), "token_type": "bearer"}

@app.post("/api/auth/login")
def login(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db)
):
    user = db.scalar(
        select(User).where(User.email == form_data.username.lower())
    )

    if not user or not verify_password(
        form_data.password, user.password_hash
    ):
        raise HTTPException(401, "Incorrect email or password")

    return {
        "access_token": make_token(user.id),
        "token_type": "bearer"
    }

@app.get("/api/documents")
def list_documents(db: Session = Depends(get_db), user: User = Depends(current_user)):
    rows = db.scalars(select(Document).where(Document.owner_id == user.id).order_by(Document.created_at.desc())).all()
    return [{"id": d.id, "filename": d.filename, "chunks": d.chunk_count,
             "created_at": d.created_at.isoformat()} for d in rows]

@app.post("/api/documents/upload")
async def upload(file: UploadFile = File(...), db: Session = Depends(get_db),
                 user: User = Depends(current_user)):
    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in ALLOWED:
        raise HTTPException(400, "Upload PDF, DOCX or TXT only")
    data = await file.read()
    if len(data) > settings.max_upload_mb * 1024 * 1024:
        raise HTTPException(413, "File exceeds upload size limit")
    stored = uuid.uuid4().hex + suffix
    path = UPLOADS / stored
    path.write_bytes(data)
    doc = Document(filename=Path(file.filename).name, stored_name=stored, owner_id=user.id)
    db.add(doc); db.commit(); db.refresh(doc)
    try:
        count = index_file(str(path), suffix, user.id, doc.id, doc.filename)
        doc.chunk_count = count; db.commit()
    except Exception as exc:
        db.delete(doc); db.commit(); path.unlink(missing_ok=True)
        raise HTTPException(422, "Indexing failed: " + str(exc)[:180])
    return {"id": doc.id, "filename": doc.filename, "chunks": count, "status": "indexed"}

@app.delete("/api/documents/{doc_id}")
def delete_document(doc_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    doc = db.scalar(select(Document).where(Document.id == doc_id, Document.owner_id == user.id))
    if not doc:
        raise HTTPException(404, "Document not found")
    delete_vectors(user.id, doc.id)
    (UPLOADS / doc.stored_name).unlink(missing_ok=True)
    db.delete(doc); db.commit()
    return {"status": "deleted"}

@app.post("/api/chat")
def chat(
    data: MultipleQuestions,
    db: Session = Depends(get_db),
    user: User = Depends(current_user)
):
    
    if not db.scalar(
        select(Document.id)
        .where(Document.owner_id == user.id)
        .limit(1)
    ):
        raise HTTPException(
            400,
            "Upload a document first"
        )

    results = []

    for question in data.questions:

        question = question.strip()

        if len(question) < 3 or len(question) > 2000:
            raise HTTPException(
                400,
                "Each question must contain 3 to 2000 characters"
            )

        try:
            sources = retrieve(question, user.id)

            answer = answer_question(question, sources)

            msg = ChatMessage(
                owner_id=user.id,
                question=question,
                answer=answer
            )

            db.add(msg)
            db.commit()
            db.refresh(msg)

            results.append({
                "message_id": msg.id,
                "question": question,
                "answer": answer,
                "sources": [
                    {
                        "source": s["filename"],
                        "chunk": s["chunk"] + 1
                    }
                    for s in sources
                ]
            })

        except Exception as exc:
            db.rollback()
            raise HTTPException(
                503,
                "RAG service unavailable: " + str(exc)[:180]
            )
    return {
        "results": results
    }
@app.get("/api/chat/history")
def history(db: Session = Depends(get_db), user: User = Depends(current_user)):
    rows = db.scalars(select(ChatMessage).where(ChatMessage.owner_id == user.id)
                      .order_by(ChatMessage.created_at.desc()).limit(50)).all()
    return [{"id": m.id, "question": m.question, "answer": m.answer,
             "created_at": m.created_at.isoformat()} for m in reversed(rows)]

@app.post("/api/feedback")
def feedback(data: FeedbackIn, db: Session = Depends(get_db), user: User = Depends(current_user)):
    msg = db.scalar(select(ChatMessage).where(ChatMessage.id == data.message_id,
                                               ChatMessage.owner_id == user.id))
    if not msg:
        raise HTTPException(404, "Message not found")
    db.add(Feedback(owner_id=user.id, message_id=msg.id, rating=data.rating, comment=data.comment))
    db.commit()
    return {"status": "saved"}
