"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useEffect, useState } from "react";
import { api, type AIStatus, type Dataset } from "@/lib/api";

export function PageIntro({ eyebrow, title, text, pro }: { eyebrow: string; title: string; text: string; pro?: boolean }) {
  return (
    <div className="page-intro">
      <span className="eyebrow">{eyebrow}</span>
      <h2>
        {title} {pro && <span className="pro-tag">PRO</span>}
      </h2>
      <p>{text}</p>
    </div>
  );
}

/** The original ".output-box": shows either content or an error string. */
export function Output({ children, error }: { children?: React.ReactNode; error?: string | null }) {
  return <div className="output-box">{error ? <span className="error-text">{error}</span> : children}</div>;
}

export function Markdown({ children }: { children: string }) {
  return (
    <div className="markdown">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{children}</ReactMarkdown>
    </div>
  );
}

export function KeyValueTable({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <table>
      <tbody>
        {rows.map(([k, v]) => (
          <tr key={k}>
            <td>{k}</td>
            <td>{v}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Tiny hook: run an async action, keep busy/error state. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true);
    setError(null);
    try {
      return await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return undefined;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

export function useAIStatus() {
  const [status, setStatus] = useState<AIStatus | null>(null);
  useEffect(() => {
    api<AIStatus>("/ai/status").then(setStatus).catch(() => setStatus(null));
  }, []);
  return status;
}

export function AIStatusPill({ status }: { status: AIStatus | null }) {
  if (!status) return <span className="pill">AI: checking…</span>;
  return status.live ? (
    <span className="pill live">AI LIVE · {status.provider} · {status.chat_model}</span>
  ) : (
    <span className="pill" title={status.error || "Set AI_PROVIDER and AI_API_KEY in backend/.env"}>
      AI: OFFLINE DEMO MODE
    </span>
  );
}

/** Loads the user's datasets for a <select>. */
export function useDatasets() {
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const reload = () => api<Dataset[]>("/datasets").then(setDatasets).catch(() => {});
  useEffect(() => {
    reload();
  }, []);
  return { datasets, reload };
}
