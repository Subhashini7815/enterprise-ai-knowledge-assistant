
import React, { useEffect, useState } from 'react';

const API = 'http://localhost:8000';

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('token') || '');
  const [mode, setMode] = useState('login');
  const [activeTab, setActiveTab] = useState('Chat');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [docs, setDocs] = useState([]);
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState('');
  const [feedbackComments, setFeedbackComments] = useState({});
  
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  // API request helper
  async function req(path, opts = {}) {
    const headers = { ...(opts.headers || {}) };

    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    const r = await fetch(API + path, {
        ...opts,
        headers
    });

    const d = await r.json().catch(() => ({}));

    if (!r.ok) {
        let errorMessage = 'Request failed';

        if (typeof d.detail === 'string') {
            errorMessage = d.detail;
        } else if (Array.isArray(d.detail)) {
            errorMessage = d.detail
                .map(item => item.msg || JSON.stringify(item))
                .join(', ');
        } else if (d.detail && typeof d.detail === 'object') {
            errorMessage = JSON.stringify(d.detail);
        }

        throw new Error(errorMessage);
    }

    return d;
}

  // Login and registration
  
async function auth(e) {
    e.preventDefault();

    if (!email.trim() || !password.trim()) {
        setNotice('Please enter both email and password.');
        return;
    }

    setBusy(true);
    setNotice('');

    try {
        let options;

        if (mode === 'login') {
            const formData = new URLSearchParams();

            formData.append('username', email.trim());
            formData.append('password', password);

            options = {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded'
                },
                body: formData
            };
        } else {
            options = {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    email: email.trim(),
                    password: password
                })
            };
        }

        const r = await fetch(API + '/api/auth/' + mode, options);
        const d = await r.json().catch(() => ({}));

        if (!r.ok) {
            let message = 'Authentication failed.';

            if (typeof d.detail === 'string') {
                message = d.detail;
            } else if (Array.isArray(d.detail)) {
                message = d.detail.map(x => x.msg).join(', ');
            }

            throw new Error(message);
        }

        if (!d.access_token) {
            throw new Error('No access token received from server.');
        }

        localStorage.setItem('token', d.access_token);
        setToken(d.access_token);
        setActiveTab('Chat');
        setPassword('');
        setNotice(
            mode === 'login'
                ? 'Login successful! Welcome back.'
                : 'Registration successful! Your account has been created.'
        );

    } catch (error) {
        setNotice(error.message);
    } finally {
        setBusy(false);
    }
}

  // Load documents and chat history
  async function load() {
    try {
      const [d, h] = await Promise.all([
        req('/api/documents'),
        req('/api/chat/history')
      ]);

      setDocs(d);
      setMessages(h);

    } catch (e) {
      setNotice(e.message);
    }
  }

  useEffect(() => {
    if (token) {
      load();
    }
  }, [token]);

  // Document upload
  async function upload(e) {
    const f = e.target.files?.[0];

    if (!f) return;

    const fd = new FormData();
    fd.append('file', f);

    setBusy(true);
    setNotice('');

    try {
      await req('/api/documents/upload', {
        method: 'POST',
        body: fd
      });

      await load();
      setNotice('Document uploaded and indexed successfully.');

    } catch (e) {
      setNotice(e.message);
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  }

  // Delete document
  async function remove(id) {
    if (!window.confirm('Are you sure you want to delete this document?')) {
      return;
    }

    try {
      await req('/api/documents/' + id, {
        method: 'DELETE'
      });

      await load();
      setNotice('Document deleted successfully.');

    } catch (e) {
      setNotice(e.message);
    }
  }

  // Ask AI
  async function ask(e) {
    e.preventDefault();

    if (!question.trim() || busy) return;

    const q = question.trim();
    const tempId = Date.now();

    setQuestion('');
    setBusy(true);

    setMessages(prev => [
        ...prev,
        {
            id: tempId,
            question: q,
            answer: 'Thinking...',
            sources: []
        }
    ]);

    try {
        const d = await req('/api/chat', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                questions: [q]
            })
        });

        console.log('API RESPONSE:', d);

        const result = d.results?.[0];
        console.log('MESSAGE ID:', result?.message_id);
        console.log('FULL RESULT:', result);

        if (!result) {
            throw new Error('No answer returned by the backend');
        }

        
        setMessages(prev =>
            prev.map(m =>
                m.id === tempId
                    ? {
                        ...m,
                        id: result.message_id,
                        question: result.question,
                        answer: result.answer,
                        sources: result.sources || []
                    }
                    : m
            )
        );


    } catch (error) {
        console.error('CHAT ERROR:', error);

        setMessages(prev =>
            prev.map(m =>
                m.id === tempId
                    ? {
                        ...m,
                        answer: 'Error: ' + error.message
                    }
                    : m
            )
        );

    } finally {
        setBusy(false);
    }
}
  // Submit feedback
  

async function rate(id, rating, comment = '') {
    try {
        await req('/api/feedback', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                message_id: id,
                rating: rating,
                comment: comment.trim() || null
            })
        });

        setNotice('Feedback submitted successfully.');

    } catch (e) {
        setNotice('Feedback failed: ' + e.message);
    }
}

  // Logout
  function logout() {
    localStorage.removeItem('token');

    setToken('');
    setDocs([]);
    setMessages([]);
    setQuestion('');
    setPassword('');
    setMode('login');
    setActiveTab('Chat');
    setNotice('');
  }

  const tabs = [
    { name: 'Documents', icon: '▤' },
    { name: 'Upload', icon: '＋' },
    { name: 'AI Chat', icon: '✧' },
    { name: 'History', icon: '◷' },
    { name: 'Feedback', icon: '☆' }
  ];

  // Shared authentication and navigation layout
  return (
    <div className="app-shell">

      <header className="topbar">

        <div className="brand">
          <div className="brand-icon">✦</div>
          <div>
            <h2>KnowFlow</h2>
            <small>ENTERPRISE AI</small>
          </div>
        </div>

        <nav className="navigation">

          {!token ? (
            <>
              <button
                className={mode === 'login' ? 'nav-item active' : 'nav-item'}
                onClick={() => {
                  setMode('login');
                  setNotice('');
                }}
              >
                Sign In
              </button>

              <button
                className={mode === 'register' ? 'nav-item active' : 'nav-item'}
                onClick={() => {
                  setMode('register');
                  setNotice('');
                }}
              >
                Register
              </button>

              {tabs.map(tab => (
                <button
                  key={tab.name}
                  className="nav-item locked"
                  disabled
                  title="Please login to access this section"
                >
                  <span>{tab.icon}</span> {tab.name} 🔒
                </button>
              ))}
            </>
          ) : (
            tabs.map(tab => (
              <button
                key={tab.name}
                className={
                  activeTab === tab.name ? 'nav-item active' : 'nav-item'
                }
                onClick={() => {
                  setActiveTab(tab.name);
                  setNotice('');
                }}
              >
                <span>{tab.icon}</span> {tab.name}
              </button>
            ))
          )}

        </nav>

        <div className="account-area">
          {token ? (
            <>
              <span className="online-status">
                <i></i> Online
              </span>

              <button className="logout-btn" onClick={logout}>
                Logout ↗
              </button>
            </>
          ) : (
            <span className="secure-label">● Secure Workspace</span>
          )}
        </div>

      </header>

      <main className="main-content">

        {notice && (
          <div className="notice" onClick={() => setNotice('')}>
            {notice} <span>×</span>
          </div>
        )}

        {/* LOGIN AND REGISTER */}

        {!token && (
          <section className="auth-section">

            <div className="auth-info">
              <span className="eyebrow">INTELLIGENT DOCUMENT MANAGEMENT</span>

              <h1>
                Your Knowledge.
                <br />
                <span>One Intelligent Workspace.</span>
              </h1>

              <p>
                Connect your documents, retrieve information and
                get intelligent answers with your enterprise AI assistant.
              </p>

              <div className="feature-list">
                <div>✓ Secure document management</div>
                <div>✓ AI-powered question answering</div>
                <div>✓ Intelligent document retrieval</div>
              </div>
            </div>

            <form className="auth-card" onSubmit={auth}>

              <div className="auth-logo">✦</div>

              <span className="eyebrow">WELCOME TO KNOWFLOW</span>

              <h2>
                {mode === 'login' ? 'Sign in to your account' : 'Create your account'}
              </h2>

              <p>
                {mode === 'login'
                  ? 'Enter your credentials to continue.'
                  : 'Register to access your AI workspace.'}
              </p>

              <label>Email Address</label>

              <input
                type="email"
                placeholder="name@company.com"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
              />

              <label>Password</label>

              <input
                type="password"
                placeholder="Enter your password"
                minLength="8"
                required
                value={password}
                onChange={e => setPassword(e.target.value)}
              />

              <button className="primary-btn" disabled={busy}>
                {busy
                  ? 'Please wait...'
                  : mode === 'login'
                    ? 'Sign In →'
                    : 'Create Account →'}
              </button>

              {notice && (
                <div className="notice">
                  {notice}
                </div>
              )}

              <div className="auth-switch">
                {mode === 'login'
                  ? "Don't have an account?"
                  : 'Already have an account?'}

                <button
                  type="button"
                  onClick={() => {
                    setMode(mode === 'login' ? 'register' : 'login');
                    setNotice('');
                  }}
                >
                  {mode === 'login' ? ' Register' : ' Sign In'}
                </button>
              </div>

              <div className="auth-security">
                🔒 Your workspace is protected
              </div>

            </form>

          </section>
        )}

        {/* AUTHENTICATED APPLICATION */}

        {token && (
          <>

            <section className="page-heading">
              <div>
                <span className="eyebrow">ENTERPRISE AI KNOWLEDGE PLATFORM</span>

                <h1>
                  {activeTab === 'Documents' && 'Document Management'}
                  {activeTab === 'Upload' && 'Upload Documents'}
                  {activeTab === 'AI Chat' && 'AI Knowledge Assistant'}
                  {activeTab === 'History' && 'Conversation History'}
                  {activeTab === 'Feedback' && 'Feedback Center'}
                </h1>

                <p>
                  {activeTab === 'Documents' && 'Manage and organize your knowledge base.'}
                  {activeTab === 'Upload' && 'Add documents to your AI knowledge base.'}
                  {activeTab === 'AI Chat' && 'Ask questions and discover insights from your documents.'}
                  {activeTab === 'History' && 'Review your previous AI conversations.'}
                  {activeTab === 'Feedback' && 'Rate the quality of your AI responses.'}
                </p>
              </div>

              <div className="workspace-badge">
                <span>●</span> Private Workspace
              </div>
            </section>

            {/* DOCUMENTS */}

            {activeTab === 'Documents' && (
              <section className="panel">

                <div className="panel-header">
                  <div>
                    <h2>Your Documents</h2>
                    <p>All indexed documents in your knowledge base.</p>
                  </div>

                  <span className="count-badge">
                    {docs.length} Documents
                  </span>
                </div>

                {docs.length === 0 ? (
                  <div className="empty-state">
                    <div>▤</div>
                    <h3>No documents found</h3>
                    <p>Upload your first document to get started.</p>

                    <button
                      className="primary-btn small-btn"
                      onClick={() => setActiveTab('Upload')}
                    >
                      Upload Document
                    </button>
                  </div>
                ) : (
                  <div className="document-list">

                    {docs.map(d => (
                      <div className="document-row" key={d.id}>

                        <div className="file-icon">PDF</div>

                        <div className="file-details">
                          <strong>{d.filename}</strong>
                          <small>{d.chunks} indexed chunks</small>
                        </div>

                        <span className="file-status">
                          ● Indexed
                        </span>

                        <button
                          className="delete-btn"
                          onClick={() => remove(d.id)}
                        >
                          Delete
                        </button>

                      </div>
                    ))}

                  </div>
                )}

              </section>
            )}

            {/* UPLOAD */}

            {activeTab === 'Upload' && (
              <section className="panel upload-panel">

                <div className="upload-icon">↑</div>

                <h2>Upload your documents</h2>

                <p>
                  Add your company knowledge to the AI retrieval system.
                </p>

                <label className="drop-zone">

                  <div className="drop-icon">＋</div>

                  <strong>Choose a document to upload</strong>

                  <span>Supported formats: PDF, DOCX, TXT</span>

                  <input
                    type="file"
                    accept=".pdf,.docx,.txt"
                    onChange={upload}
                    disabled={busy}
                  />

                </label>

                {busy && (
                  <p className="loading-text">
                    Processing your document...
                  </p>
                )}

                <div className="upload-info">
                  Documents are indexed and made available for AI retrieval.
                </div>

              </section>
            )}

            {/* AI CHAT */}

            {activeTab === 'AI Chat' && (
              <section className="chat-panel">

                <div className="chat-window">

                  {messages.length === 0 ? (
                    <div className="welcome">

                      <div className="welcome-icon">✧</div>

                      <h2>What would you like to know?</h2>

                      <p>
                        Ask questions about your uploaded company documents.
                        Your AI assistant will retrieve relevant information
                        and provide answers with source references.
                      </p>

                      <div className="suggestions">

                        {[
                          'Summarize my uploaded documents',
                          'What is the leave policy?',
                          'Explain the onboarding process'
                        ].map(q => (
                          <button
                            key={q}
                            onClick={() => setQuestion(q)}
                          >
                            ↗ {q}
                          </button>
                        ))}

                      </div>

                      {!docs.length && (
                        <small>
                          Upload a document before asking questions.
                        </small>
                      )}

                    </div>
                  ) : (
                    messages.map((m, i) => (
                      <article className="message" key={m.id || i}>

                        <span className="message-label">YOU</span>

                        <p className="question-text">
                          {m.question}
                        </p>

                        <span className="message-label ai-label">
                          ✦ KNOWFLOW AI
                        </span>

                        <p className="answer-text">
                          {m.answer}
                        </p>
                        
                        {m.id && (
                          <>
                            <textarea
                              placeholder="Write your feedback or suggestions..."
                              value={feedbackComments[m.id] || ''}
                              maxLength={1000}
                              onChange={(e) =>
                                setFeedbackComments({
                                  ...feedbackComments,
                                  [m.id]: e.target.value
                                })
                              }
                            />

                            <div className="feedback-actions">
                              <span>Rate this response:</span>

                              <button onClick={() => rate(m.id, 5, feedbackComments[m.id] || '')}>
                                Helpful
                              </button>

                              <button onClick={() => rate(m.id, 1, feedbackComments[m.id] || '')}>
                                Not Helpful
                              </button>
                            </div>
                          </>
                        )}

                        {m.sources?.length > 0 && (
                          <div className="sources">
                            <strong>Source References</strong>

                            {m.sources.map((s, j) => (
                              <span key={j}>
                                {s.source} · Chunk {s.chunk}
                              </span>
                            ))}
                          </div>
                        )}

                        {m.id && (
                          <div className="rate">
                            Was this response helpful?

                            <button onClick={() => rate(m.id, 5)}>
                              👍
                            </button>

                            <button onClick={() => rate(m.id, 1)}>
                              👎
                            </button>
                          </div>
                        )}

                      </article>
                    ))
                  )}

                </div>

                <form className="composer" onSubmit={ask}>

                  <textarea
                    placeholder="Ask anything about your documents..."
                    value={question}
                    onChange={e => setQuestion(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        ask(e);
                      }
                    }}
                  />

                  <div>
                    <small>AI answers are grounded in your documents.</small>

                    <button
                      disabled={busy || !question.trim()}
                    >
                      {busy ? 'Processing...' : 'Ask AI ↑'}
                    </button>
                  </div>

                </form>

              </section>
            )}

            {/* HISTORY */}

            {activeTab === 'History' && (
              <section className="panel">

                <div className="panel-header">
                  <div>
                    <h2>Previous Conversations</h2>
                    <p>Your conversation history from the AI assistant.</p>
                  </div>

                  <span className="count-badge">
                    {messages.length} Conversations
                  </span>
                </div>

                {messages.length === 0 ? (
                  <div className="empty-state">
                    <div>◷</div>
                    <h3>No conversation history</h3>
                    <p>Your previous questions will appear here.</p>
                  </div>
                ) : (
                  <div className="history-list">

                    {messages.map((m, i) => (
                      <article className="history-item" key={m.id || i}>

                        <small>QUESTION {i + 1}</small>

                        <h3>{m.question}</h3>

                        <p>{m.answer}</p>

                        <button
                          className="text-btn"
                          onClick={() => setActiveTab('AI Chat')}
                        >
                          Open AI Chat →
                        </button>

                      </article>
                    ))}

                  </div>
                )}

              </section>
            )}

            {/* FEEDBACK */}

            {activeTab === 'Feedback' && (
              <section className="panel">

                <div className="panel-header">
                  <div>
                    <h2>Response Feedback</h2>
                    <p>Help improve your AI assistant by rating responses.</p>
                  </div>
                </div>

                {messages.filter(m => m.id).length === 0 ? (
                  <div className="empty-state">
                    <div>☆</div>
                    <h3>No responses to rate</h3>
                    <p>Ask a question in AI Chat to provide feedback.</p>

                    <button
                      className="primary-btn small-btn"
                      onClick={() => setActiveTab('AI Chat')}
                    >
                      Open AI Chat
                    </button>
                  </div>
                ) : (
                  <div className="feedback-list">

                    {messages.filter(m => m.id).map(m => (
                      <article className="feedback-item" key={m.id}>

                        <strong>{m.question}</strong>

                        <p>{m.answer}</p>

                        <div className="feedback-actions">
                          <span>Rate this response:</span>

                          <button type="button" onClick={() => rate(m.id, 5)}>
                            Helpful
                          </button>

                          <button type="button" onClick={() => rate(m.id, 1)}>
                            Not Helpful
                          </button>
                        </div>

                      </article>
                    ))}

                  </div>
                )}

              </section>
            )}

            <footer className="app-footer">
              Enterprise AI Knowledge Assistant · Powered by RAG
              <span>AI can make mistakes. Verify important information.</span>
            </footer>

          </>
        )}

      </main>

    </div>
  );
}

