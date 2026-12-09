"use client";

import { useEffect, useState } from "react";
import { AIStatusPill, Output, PageIntro, useAIStatus, useAction } from "@/components/ui";
import { api, download, fmtBytes, type DocumentItem } from "@/lib/api";

interface Hit { document_id: string; title: string; chunk_index: number; content: string; score: number }

export default function KnowledgeBase() {
  const status = useAIStatus();
  const [docs, setDocs] = useState<DocumentItem[]>([]);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [notice, setNotice] = useState("");
  const upload = useAction();
  const search = useAction();

  const load = () => api<DocumentItem[]>("/knowledge").then(setDocs).catch(() => {});
  useEffect(() => { load(); }, []);

  const onFiles = (files: FileList | null) => upload.run(async () => {
    if (!files?.length) return;
    for (const f of Array.from(files)) {
      const form = new FormData();
      form.append("file", f);
      const d = await api<DocumentItem>("/knowledge", { form });
      setNotice(`“${d.title}” indexed: ${d.n_chunks} chunks embedded into pgvector.`);
      await load();
    }
  });

  const runSearch = () => search.run(async () => {
    const r = await api<{ results: Hit[] }>("/knowledge/search", { body: { query, top_k: 6 } });
    setHits(r.results);
  });

  const reindex = () => upload.run(async () => {
    const r = await api<{ reindexed: number; failed: number; embedding_backend: string }>("/knowledge/reindex", { method: "POST" });
    setNotice(`Re-indexed ${r.reindexed} documents with ${r.embedding_backend} (${r.failed} failed).`);
    load();
  });

  const remove = async (id: string) => {
    await api(`/knowledge/${id}`, { method: "DELETE" });
    load();
  };

  return (
    <>
      <PageIntro eyebrow="AI • RAG • PGVECTOR" title="Knowledge Base" text="Upload lecture notes, papers and books. They are stored in S3, split into chunks, embedded, and saved as vectors in PostgreSQL (pgvector) so the AI Assistant can answer from them." />
      <div className="panel">
        <div className="row"><AIStatusPill status={status} /><span className="pill">EMBEDDINGS · {status?.embedding_backend || "…"}</span></div>
        <div className="pipeline">
          <span>📄 Upload</span>→<span>☁ S3</span>→<span>✂ Extract &amp; chunk</span>→<span>🧮 Embed</span>→<span>🐘 pgvector</span>→<span>🔎 Cosine search</span>→<span>✧ AI answer</span>
        </div>
        <label className="upload-area" htmlFor="kbFile" style={{ marginTop: 16 }}>
          <span className="upload-icon">⇧</span><h3>{upload.busy ? "Uploading & indexing…" : "Add documents"}</h3>
          <p>PDF, DOCX, TXT, MD or CSV — up to 20 MB each. You can select several files.</p>
          <span className="btn btn-outline">Choose files</span>
          <input id="kbFile" type="file" multiple hidden accept=".pdf,.docx,.txt,.md,.csv" disabled={upload.busy}
            onChange={(e) => { onFiles(e.target.files); e.target.value = ""; }} />
        </label>
        <Output error={upload.error}>{notice || "Documents you add will be listed below."}</Output>
      </div>

      <div className="panel">
        <div className="row"><h3 style={{ margin: 0 }}>Your documents ({docs.length})</h3><span className="spacer" />
          {docs.length > 0 && <button className="btn btn-outline btn-small" onClick={reindex} disabled={upload.busy}>Re-index all</button>}
        </div>
        <div className="doc-list" style={{ marginTop: 12 }}>
          {docs.map((d) => (
            <div key={d.id} className="doc-item">
              <span className="doc-icon">❖</span>
              <div>
                <strong>{d.title}</strong>
                <div className="doc-meta">
                  {fmtBytes(d.size_bytes)} · {d.n_chunks} chunks · {d.n_characters.toLocaleString()} characters · {new Date(d.created_at).toLocaleDateString()}
                  {d.status === "failed" && <span className="error-text"> · failed: {d.error}</span>}
                </div>
              </div>
              <span className="spacer" />
              <button className="btn btn-outline btn-small" onClick={() => download(`/knowledge/${d.id}/download`, d.title)}>Download</button>
              <button className="btn btn-outline btn-small" onClick={() => remove(d.id)}>Delete</button>
            </div>
          ))}
          {!docs.length && <p className="muted">No documents yet.</p>}
        </div>
      </div>

      <div className="panel">
        <h3>Semantic search</h3>
        <p className="muted">Find the passages most similar to your question (this is the retrieval step the AI Assistant uses).</p>
        <div className="row">
          <input style={{ flex: 1, margin: 0 }} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Enter" && query.trim() && runSearch()} placeholder="e.g. assumptions of linear regression" />
          <button className="btn btn-primary" onClick={runSearch} disabled={search.busy || !query.trim()}>Search</button>
        </div>
        {search.error && <p className="error-text">{search.error}</p>}
        {hits && (
          <div className="stack" style={{ marginTop: 14 }}>
            {hits.length ? hits.map((h, i) => (
              <div key={i} className="hit">
                <div className="hit-head"><strong>{h.title}</strong><span>part {h.chunk_index + 1}</span><span>similarity {h.score.toFixed(3)}</span></div>
                {h.content.slice(0, 600)}{h.content.length > 600 && "…"}
              </div>
            )) : <p className="muted">No results — upload some documents first.</p>}
          </div>
        )}
      </div>
    </>
  );
}
