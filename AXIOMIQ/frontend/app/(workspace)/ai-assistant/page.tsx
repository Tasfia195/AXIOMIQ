"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AIStatusPill, Markdown, PageIntro, useAIStatus, useDatasets } from "@/components/ui";
import { api, type Source } from "@/lib/api";

interface Msg { role: "user" | "assistant"; content: string; sources?: Source[] }
interface SessionItem { id: string; title: string; mode: string; created_at: string }

const MODES = [
  ["general", "Data Science Q&A"], ["explain", "Explain a concept"], ["math", "Solve maths / statistics"],
  ["code", "Python code help"], ["research", "Research supervisor"],
] as const;

export default function Assistant() {
  const status = useAIStatus();
  const { datasets } = useDatasets();
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [mode, setMode] = useState<string>("general");
  const [useKB, setUseKB] = useState(true);
  const [datasetId, setDatasetId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  const loadSessions = () => api<SessionItem[]>("/ai/sessions").then(setSessions).catch(() => {});
  useEffect(() => { loadSessions(); }, []);
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, busy]);

  const open = async (id: string) => {
    setSessionId(id);
    setError(null);
    const msgs = await api<Msg[]>(`/ai/sessions/${id}`);
    setMessages(msgs.map((m) => ({ role: m.role, content: m.content, sources: m.sources })));
  };

  const remove = async (id: string) => {
    await api(`/ai/sessions/${id}`, { method: "DELETE" });
    if (id === sessionId) { setSessionId(null); setMessages([]); }
    loadSessions();
  };

  const send = async () => {
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    setError(null);
    setMessages((m) => [...m, { role: "user", content: text }]);
    setBusy(true);
    try {
      const r = await api<{ session_id: string; answer: string; sources: Source[] }>("/ai/chat", {
        body: { message: text, session_id: sessionId, mode, use_knowledge_base: useKB, dataset_id: datasetId || null },
      });
      setMessages((m) => [...m, { role: "assistant", content: r.answer, sources: r.sources }]);
      if (!sessionId) { setSessionId(r.session_id); loadSessions(); }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageIntro eyebrow="PREMIUM FEATURE" title="AI Data Science Assistant" pro
        text="Chat with an AI tutor. With Knowledge Base on, answers are grounded in your own uploaded notes (RAG with pgvector)." />
      <div className="chat-layout">
        <div className="panel">
          <button className="btn btn-primary btn-small" style={{ width: "100%" }} onClick={() => { setSessionId(null); setMessages([]); }}>+ New chat</button>
          <div className="chat-sessions" style={{ marginTop: 12 }}>
            {sessions.map((s) => (
              <button key={s.id} className={s.id === sessionId ? "active" : ""} onClick={() => open(s.id)}>
                {s.title.slice(0, 38)}
                <span className="del" title="Delete" onClick={(e) => { e.stopPropagation(); remove(s.id); }}>✕</span>
              </button>
            ))}
            {!sessions.length && <p className="muted" style={{ fontSize: 11 }}>No conversations yet.</p>}
          </div>
        </div>

        <div className="panel chat-window">
          <div className="row" style={{ marginBottom: 10 }}>
            <AIStatusPill status={status} />
            <span className="spacer" />
            <Link href="/knowledge-base" className="muted" style={{ fontSize: 11 }}>Manage knowledge base →</Link>
          </div>
          <div className="chat-messages">
            {!messages.length && (
              <div className="output-box">
                Try: <em>“Explain the bias–variance trade-off with an example”</em>, <em>“Which test should I use to compare two group means?”</em>,
                or attach a dataset and ask <em>“Which columns need cleaning?”</em>
              </div>
            )}
            {messages.map((m, i) => (
              <div key={i} className={`bubble ${m.role}`}>
                <div className="who">{m.role === "user" ? "YOU" : "AXIOMIQ AI"}</div>
                {m.role === "assistant" ? <Markdown>{m.content}</Markdown> : <div style={{ whiteSpace: "pre-wrap" }}>{m.content}</div>}
                {!!m.sources?.length && (
                  <div className="sources">
                    {m.sources.map((s, j) => (
                      <details key={j}>
                        <summary>[{j + 1}] {s.title} · part {s.chunk_index + 1} · similarity {s.score.toFixed(3)}</summary>
                        <p>{s.excerpt}…</p>
                      </details>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {busy && <div className="typing">AXIOMIQ AI is thinking…</div>}
            <div ref={bottom} />
          </div>
          {error && <p className="error-text">{error}</p>}
          <div className="chat-input">
            <div className="chat-options">
              <select value={mode} onChange={(e) => setMode(e.target.value)}>
                {MODES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
              <select value={datasetId} onChange={(e) => setDatasetId(e.target.value)}>
                <option value="">No dataset attached</option>
                {datasets.map((d) => <option key={d.id} value={d.id}>📊 {d.name}</option>)}
              </select>
              <label className="check"><input type="checkbox" checked={useKB} onChange={(e) => setUseKB(e.target.checked)} /> Use my knowledge base</label>
            </div>
            <textarea value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask a Data Science question… (Enter to send, Shift+Enter for a new line)"
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
            <button className="btn btn-primary" onClick={send} disabled={busy || !input.trim()}>Send</button>
          </div>
        </div>
      </div>
    </>
  );
}
