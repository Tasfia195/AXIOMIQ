"use client";

import { useEffect, useState } from "react";
import { CorrelationHeatmap, HistogramChart } from "@/components/charts";
import { Markdown, Output, PageIntro, useAction, useDatasets } from "@/components/ui";
import { api, download, fmtBytes, type Dataset } from "@/lib/api";

interface Validation {
  quality: { score: number };
  total_issues: number;
  outliers: number;
  rule_violations: number;
  findings: { severity: string; column: string; issue: string; detail: string }[];
  recommendations: string[];
}
interface Rule { column: string; min: number | null; max: number | null }

const fmtNum = (v: unknown) => (typeof v === "number" ? Number(v.toPrecision(5)).toString() : v === null || v === undefined ? "—" : String(v));

export default function DatasetLab() {
  const { datasets, reload } = useDatasets();
  const [current, setCurrent] = useState<Dataset | null>(null);
  const [tab, setTab] = useState<"profile" | "visualize" | "clean" | "validate" | "ai">("profile");
  const [hist, setHist] = useState<{ column: string; counts: number[]; edges: number[] } | null>(null);
  const [histCol, setHistCol] = useState("");
  const [cleanOpts, setCleanOpts] = useState({ missing: "median", drop_duplicates: true, scaling: "none", remove_outliers: false });
  const [cleanMsg, setCleanMsg] = useState<React.ReactNode>("Cleaning creates a NEW dataset in S3 — your original file is never changed.");
  const [rules, setRules] = useState<Rule[]>([]);
  const [rule, setRule] = useState({ column: "", min: "", max: "" });
  const [validation, setValidation] = useState<Validation | null>(null);
  const [insights, setInsights] = useState("");
  const act = useAction();

  const open = (id: string) => act.run(async () => {
    const d = await api<Dataset>(`/datasets/${id}`);
    setCurrent(d);
    setHist(null);
    setValidation(null);
    setInsights("");
    setRules([]);
    const firstNum = d.profile?.columns.find((c) => c.kind === "numeric")?.name || "";
    setHistCol(firstNum);
    setRule({ column: firstNum, min: "", max: "" });
  });

  useEffect(() => {
    if (!current && datasets.length) open(datasets[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datasets]);

  const upload = (f: File | undefined) => f && act.run(async () => {
    const form = new FormData();
    form.append("file", f);
    const d = await api<Dataset>("/datasets", { form });
    await reload();
    await open(d.id);
    setTab("profile");
  });

  const drawHist = () => current && histCol && act.run(async () => {
    setHist(await api(`/datasets/${current.id}/histogram?column=${encodeURIComponent(histCol)}&bins=20`));
  });

  const clean = () => current && act.run(async () => {
    const d = await api<Dataset>(`/datasets/${current.id}/clean`, { body: cleanOpts });
    await reload();
    setCleanMsg(<><h4>Created “{d.name}”</h4><ul>{(d.profile?.cleaning_log || []).map((l) => <li key={l}>{l}</li>)}</ul>
      <p>Quality score: {current.profile?.quality.score} → <strong>{d.profile?.quality.score}</strong></p></>);
    setCurrent(d);
  });

  const validate = () => current && act.run(async () => {
    setValidation(await api<Validation>(`/datasets/${current.id}/validate`, { body: { rules } }));
  });

  const addRule = () => {
    if (!rule.column || (rule.min === "" && rule.max === "")) return;
    setRules([...rules, { column: rule.column, min: rule.min === "" ? null : Number(rule.min), max: rule.max === "" ? null : Number(rule.max) }]);
    setRule({ ...rule, min: "", max: "" });
  };

  const getInsights = () => current && act.run(async () => {
    const r = await api<{ insights: string }>(`/ai/datasets/${current.id}/insights`, { method: "POST" });
    setInsights(r.insights);
  });

  const remove = () => current && act.run(async () => {
    if (!confirm(`Delete “${current.name}” from S3 and the database?`)) return;
    await api(`/datasets/${current.id}`, { method: "DELETE" });
    setCurrent(null);
    await reload();
  });

  const p = current?.profile;
  const numericCols = p?.columns.filter((c) => c.kind === "numeric").map((c) => c.name) || [];

  return (
    <>
      <PageIntro eyebrow="DATA ANALYTICS · PYTHON" title="Advanced Dataset Analyzer" text="Upload a CSV. It is saved to S3 and analysed on the server with pandas — profiling, cleaning, DataGuard validation, charts and AI insights." />

      <div className="panel">
        <div className="row">
          <label className="btn btn-primary" htmlFor="datasetFile" style={{ margin: 0 }}>{act.busy ? "Working…" : "⇧ Upload CSV"}</label>
          <input id="datasetFile" type="file" accept=".csv,text/csv" hidden onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
          <select className="select-inline" style={{ margin: 0 }} value={current?.id || ""} onChange={(e) => open(e.target.value)}>
            <option value="" disabled>{datasets.length ? "Choose a dataset" : "No datasets yet"}</option>
            {datasets.map((d) => <option key={d.id} value={d.id}>{d.parent_id ? "↳ " : ""}{d.name} ({d.n_rows}×{d.n_columns})</option>)}
          </select>
          <span className="spacer" />
          {current && <>
            <button className="btn btn-outline btn-small" onClick={() => download(`/datasets/${current.id}/download`, current.name)}>Download CSV</button>
            <button className="btn btn-outline btn-small" onClick={remove}>Delete</button>
          </>}
        </div>
        {act.error && <p className="error-text">{act.error}</p>}
      </div>

      {p && current && (
        <>
          <div className="stat-tiles">
            <div className="stat-tile"><span>QUALITY SCORE</span><strong>{p.quality.score}</strong><small>out of 100</small></div>
            <div className="stat-tile"><span>ROWS × COLUMNS</span><strong>{p.n_rows.toLocaleString()} × {p.n_columns}</strong><small>{fmtBytes(current.size_bytes)} in S3</small></div>
            <div className="stat-tile"><span>MISSING CELLS</span><strong>{p.quality.missing_cells}</strong><small>{p.quality.missing_pct}% of all cells</small></div>
            <div className="stat-tile"><span>DUPLICATES / OUTLIERS</span><strong>{p.quality.duplicate_rows} / {p.quality.outlier_values}</strong><small>rows / numeric values</small></div>
          </div>
          <div className="quality-progress"><div style={{ width: `${p.quality.score}%` }} /></div>

          <div className="button-row" style={{ margin: "16px 0" }}>
            {([["profile", "Dataset Profile"], ["visualize", "Visualize"], ["clean", "Clean & Preprocess"], ["validate", "DataGuard Validation"], ["ai", "✧ AI Insights"]] as const).map(([k, l]) => (
              <button key={k} className={`btn ${tab === k ? "btn-primary" : "btn-outline"}`} onClick={() => setTab(k)}>{l}</button>
            ))}
          </div>

          {tab === "profile" && (
            <div className="panel">
              <h3>Columns</h3>
              <div className="table-scroll">
                <table className="data-table">
                  <thead><tr><th>Column</th><th>Type</th><th>Missing</th><th>Unique</th><th>Mean</th><th>Std</th><th>Min</th><th>Median</th><th>Max</th><th>Outliers / Top values</th></tr></thead>
                  <tbody>
                    {p.columns.map((c) => (
                      <tr key={c.name}>
                        <td><strong>{c.name}</strong></td><td>{c.kind}</td><td>{c.missing} ({c.missing_pct}%)</td><td>{c.unique}</td>
                        <td>{fmtNum(c.stats?.mean)}</td><td>{fmtNum(c.stats?.std)}</td><td>{fmtNum(c.stats?.min)}</td><td>{fmtNum(c.stats?.median)}</td><td>{fmtNum(c.stats?.max)}</td>
                        <td>{c.kind === "numeric" ? c.outliers : c.top_values?.slice(0, 3).map((t) => `${t.value} (${t.count})`).join(", ")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!!p.warnings.length && <Output><h4>Warnings</h4><ul>{p.warnings.map((w) => <li key={w}>{w}</li>)}</ul></Output>}
              <h3 style={{ marginTop: 20 }}>Preview (first {p.preview.rows.length} rows)</h3>
              <div className="table-scroll">
                <table className="data-table">
                  <thead><tr>{p.preview.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
                  <tbody>{p.preview.rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j}>{fmtNum(v)}</td>)}</tr>)}</tbody>
                </table>
              </div>
            </div>
          )}

          {tab === "visualize" && (
            <div className="grid-2">
              <div className="panel">
                <h3>Distribution</h3>
                <div className="row">
                  <select style={{ margin: 0, flex: 1 }} value={histCol} onChange={(e) => setHistCol(e.target.value)}>
                    {numericCols.map((c) => <option key={c}>{c}</option>)}
                  </select>
                  <button className="btn btn-primary" onClick={drawHist} disabled={!histCol}>Draw histogram</button>
                </div>
                {hist ? <HistogramChart counts={hist.counts} edges={hist.edges} label={hist.column} /> : <p className="muted">Pick a numeric column.</p>}
              </div>
              <div className="panel">
                <h3>Correlation heatmap</h3>
                {p.correlation ? <CorrelationHeatmap columns={p.correlation.columns} matrix={p.correlation.matrix} /> : <p className="muted">Needs at least two numeric columns.</p>}
              </div>
            </div>
          )}

          {tab === "clean" && (
            <div className="panel">
              <h3>Cleaning &amp; preprocessing (pandas)</h3>
              <div className="two-columns">
                <div><label>Missing values</label>
                  <select value={cleanOpts.missing} onChange={(e) => setCleanOpts({ ...cleanOpts, missing: e.target.value })}>
                    <option value="none">Leave as is</option><option value="mean">Fill numeric with mean, text with mode</option>
                    <option value="median">Fill numeric with median, text with mode</option><option value="mode">Fill everything with mode</option>
                    <option value="drop">Remove rows with missing values</option>
                  </select>
                </div>
                <div><label>Numeric scaling</label>
                  <select value={cleanOpts.scaling} onChange={(e) => setCleanOpts({ ...cleanOpts, scaling: e.target.value })}>
                    <option value="none">No scaling</option><option value="minmax">Min-Max (0 to 1)</option><option value="zscore">Z-score standardisation</option>
                  </select>
                </div>
              </div>
              <div className="row" style={{ margin: "10px 0" }}>
                <label className="check"><input type="checkbox" checked={cleanOpts.drop_duplicates} onChange={(e) => setCleanOpts({ ...cleanOpts, drop_duplicates: e.target.checked })} /> Remove duplicate rows</label>
                <label className="check"><input type="checkbox" checked={cleanOpts.remove_outliers} onChange={(e) => setCleanOpts({ ...cleanOpts, remove_outliers: e.target.checked })} /> Remove IQR outlier rows</label>
              </div>
              <button className="btn btn-primary" onClick={clean} disabled={act.busy}>Apply &amp; save as new dataset</button>
              <Output>{cleanMsg}</Output>
            </div>
          )}

          {tab === "validate" && (
            <div className="panel">
              <h3>DataGuard validation rules</h3>
              <div className="three-columns">
                <div><label>Column</label><select value={rule.column} onChange={(e) => setRule({ ...rule, column: e.target.value })}>{numericCols.map((c) => <option key={c}>{c}</option>)}</select></div>
                <div><label>Minimum</label><input type="number" value={rule.min} onChange={(e) => setRule({ ...rule, min: e.target.value })} placeholder="e.g. 0" /></div>
                <div><label>Maximum</label><input type="number" value={rule.max} onChange={(e) => setRule({ ...rule, max: e.target.value })} placeholder="e.g. 100" /></div>
              </div>
              <div className="row">
                <button className="btn btn-outline btn-small" onClick={addRule}>+ Add rule</button>
                {rules.map((r, i) => <span key={i} className="pill">{r.column} ∈ [{r.min ?? "−∞"}, {r.max ?? "∞"}] <a onClick={() => setRules(rules.filter((_, j) => j !== i))} style={{ cursor: "pointer" }}>✕</a></span>)}
              </div>
              <button className="btn btn-primary" style={{ marginTop: 12 }} onClick={validate} disabled={act.busy}>Run full validation</button>
              {validation && (
                <>
                  <div className="stat-tiles">
                    <div className="stat-tile"><span>QUALITY</span><strong>{validation.quality.score}</strong></div>
                    <div className="stat-tile"><span>ISSUES</span><strong>{validation.total_issues}</strong></div>
                    <div className="stat-tile"><span>OUTLIERS</span><strong>{validation.outliers}</strong></div>
                    <div className="stat-tile"><span>RULE VIOLATIONS</span><strong>{validation.rule_violations}</strong></div>
                  </div>
                  <div className="grid-2">
                    <div>
                      <h4>Findings</h4>
                      <div className="table-scroll"><table className="data-table"><tbody>
                        {validation.findings.map((f, i) => <tr key={i}><td><span className={`pill ${f.severity}`}>{f.severity.toUpperCase()}</span></td><td><strong>{f.column}</strong></td><td>{f.issue}: {f.detail}</td></tr>)}
                      </tbody></table></div>
                    </div>
                    <div><h4>Recommendations</h4><Output><ul>{validation.recommendations.map((r) => <li key={r}>{r}</li>)}</ul></Output></div>
                  </div>
                </>
              )}
            </div>
          )}

          {tab === "ai" && (
            <div className="panel">
              <h3>AI dataset review</h3>
              <p className="muted">The dataset profile (not the raw rows) is sent to the AI engine, which explains quality problems and suggests a cleaning plan and models.</p>
              <button className="btn btn-primary" onClick={getInsights} disabled={act.busy}>{act.busy ? "Analysing…" : "Generate AI insights"}</button>
              {insights && <Output><Markdown>{insights}</Markdown></Output>}
            </div>
          )}
        </>
      )}
    </>
  );
}
