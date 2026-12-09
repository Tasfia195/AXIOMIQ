"use client";

import { useEffect, useState } from "react";
import { AIStatusPill, Markdown, Output, PageIntro, useAIStatus, useAction } from "@/components/ui";
import { api } from "@/lib/api";

interface Solve { id: string; instructions: string; answer: string; created_at: string; image_url: string | null }

export default function AISolver() {
  const status = useAIStatus();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [instructions, setInstructions] = useState("");
  const [result, setResult] = useState<Solve | null>(null);
  const [history, setHistory] = useState<Solve[]>([]);
  const { busy, error, setError, run } = useAction();

  useEffect(() => { api<Solve[]>("/ai/solves").then(setHistory).catch(() => {}); }, []);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const choose = (f: File | undefined) => {
    if (!f) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(f.type)) return setError("Choose a JPG, PNG or WEBP image.");
    if (f.size > 8 * 1024 * 1024) return setError("Image must be 8 MB or smaller.");
    setError(null);
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  const solve = () => run(async () => {
    if (!file) throw new Error("Upload an image first.");
    const form = new FormData();
    form.append("image", file);
    form.append("instructions", instructions);
    const r = await api<Solve>("/ai/solve-image", { form });
    setResult(r);
    setHistory((h) => [r, ...h]);
  });

  return (
    <>
      <PageIntro eyebrow="PREMIUM FEATURE" title="AI Image Solver" pro text="Upload a photo of a maths or data-science problem. It is stored in S3 and solved by a vision AI model." />
      <div className="panel">
        <div className="row" style={{ marginBottom: 12 }}><AIStatusPill status={status} /></div>
        <label className="upload-area" htmlFor="problemImage">
          <span className="upload-icon">⇧</span><h3>Upload your problem image</h3>
          <p>Choose a JPG, PNG or WEBP image (maximum 8 MB).</p>
          <span className="btn btn-outline">{file ? file.name : "Choose Image"}</span>
          <input type="file" id="problemImage" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => choose(e.target.files?.[0])} />
        </label>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {preview && <img className="image-preview" src={preview} alt="Problem preview" />}
        <label>Instructions (optional)</label>
        <textarea rows={2} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Explain the solution step by step..." />
        <button className="btn btn-primary" onClick={solve} disabled={busy || !file}>{busy ? "Solving…" : "Solve with AI"}</button>
        <Output error={error}>
          {result ? <Markdown>{result.answer}</Markdown> : "Upload an image and press Solve. The answer will appear here."}
        </Output>
      </div>
      {history.length > 0 && (
        <div className="panel">
          <h3>Previous solutions</h3>
          <div className="stack">
            {history.slice(0, 8).map((h) => (
              <details key={h.id}>
                <summary>{new Date(h.created_at).toLocaleString()} {h.instructions && `— ${h.instructions.slice(0, 60)}`}</summary>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {h.image_url && <img className="image-preview" src={h.image_url} alt="" />}
                <Markdown>{h.answer}</Markdown>
              </details>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
