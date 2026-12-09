"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { HorizontalBars } from "@/components/charts";
import { KeyValueTable, Markdown, Output, PageIntro, useAction, useDatasets } from "@/components/ui";
import { api, download, type Dataset, type Experiment, type Project } from "@/lib/api";

const EMPTY = { topic: "", field: "", status: "Planning", objectives: "", notes: "", dataset_id: null as string | null };
const STATUSES = ["Planning", "Data Collection", "Analysis", "Modeling", "Writing", "Completed"];
const METRIC_LABELS: Record<string, string> = {
  accuracy: "Accuracy", precision_macro: "Precision (macro)", recall_macro: "Recall (macro)", f1_macro: "F1 (macro)",
  baseline_accuracy: "Baseline accuracy (majority class)", r2: "R²", mae: "MAE", rmse: "RMSE", baseline_mae: "Baseline MAE (predict mean)",
};
const num = (v: number) => Number(v.toFixed(4)).toString();

function ExperimentResult({ e }: { e: Experiment }) {
  const r = e.results;
  return (
    <div className="grid-2" style={{ marginTop: 14 }}>
      <div>
        <h4>{r.model_label} · {r.task} · target “{e.target}”</h4>
        {r.warnings?.map((w) => <p key={w} className="error-text">⚠ {w}</p>)}
        <KeyValueTable rows={[
          ...Object.entries(r.metrics).map(([k, v]) => [METRIC_LABELS[k] || k, num(v)] as [string, string]),
          ["Train / test rows", `${r.n_train} / ${r.n_test}`], ["Training time", `${r.training_seconds.toFixed(2)} s`],
        ]} />
        {r.confusion_matrix && (
          <>
            <h4 style={{ marginTop: 14 }}>Confusion matrix (rows = actual, columns = predicted)</h4>
            <div className="table-scroll"><table className="cm">
              <thead><tr><th />{r.confusion_matrix.labels.map((l) => <th key={l}>{l}</th>)}</tr></thead>
              <tbody>{r.confusion_matrix.matrix.map((row, i) => (
                <tr key={i}><th>{r.confusion_matrix!.labels[i]}</th>{row.map((v, j) => <td key={j} style={i === j ? { background: "rgba(25,214,176,.25)" } : undefined}>{v}</td>)}</tr>
              ))}</tbody>
            </table></div>
          </>
        )}
      </div>
      <div>
        <h4>Explainability — permutation feature importance</h4>
        <HorizontalBars labels={r.feature_importance.slice(0, 12).map((f) => f.feature)} values={r.feature_importance.slice(0, 12).map((f) => f.importance)} label="Importance" />
      </div>
    </div>
  );
}

export default function ResearchWorkspace() {
  const { datasets } = useDatasets();
  const [projects, setProjects] = useState<Project[]>([]);
  const [project, setProject] = useState<Project | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [dataset, setDataset] = useState<Dataset | null>(null);
  const [models, setModels] = useState<{ classification: Record<string, string>; regression: Record<string, string> } | null>(null);
  const [train, setTrain] = useState({ target: "", task: "auto", model: "random_forest", test_size: 25 });
  const [exclude, setExclude] = useState<string[]>([]);
  const [experiments, setExperiments] = useState<Experiment[]>([]);
  const [latest, setLatest] = useState<Experiment | null>(null);
  const [features, setFeatures] = useState<{ method: string; features: Record<string, number | string | null>[] } | null>(null);
  const [evalIn, setEvalIn] = useState({ actual: "", predicted: "" });
  const [evalOut, setEvalOut] = useState<Record<string, number | string | null> | null>(null);
  const [saved, setSaved] = useState("");
  const act = useAction();
  const report = useAction();

  const loadProjects = () => api<Project[]>("/research/projects").then((ps) => { setProjects(ps); return ps; });
  useEffect(() => {
    api<typeof models>("/datasets/models").then(setModels).catch(() => {});
    loadProjects().then((ps) => ps[0] && select(ps[0])).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!form.dataset_id) { setDataset(null); return; }
    api<Dataset>(`/datasets/${form.dataset_id}`).then((d) => {
      setDataset(d);
      const cols = d.profile?.columns || [];
      setTrain((t) => ({ ...t, target: cols.some((c) => c.name === t.target) ? t.target : cols[cols.length - 1]?.name || "" }));
    }).catch(() => setDataset(null));
  }, [form.dataset_id]);

  const select = (p: Project) => {
    setProject(p);
    setForm({ topic: p.topic, field: p.field, status: p.status, objectives: p.objectives, notes: p.notes, dataset_id: p.dataset_id });
    setLatest(null);
    setFeatures(null);
    api<Experiment[]>(`/research/projects/${p.id}/experiments`).then(setExperiments).catch(() => setExperiments([]));
  };

  const newProject = () => { setProject(null); setForm(EMPTY); setExperiments([]); setLatest(null); setFeatures(null); };

  const save = () => act.run(async () => {
    const p = project
      ? await api<Project>(`/research/projects/${project.id}`, { method: "PUT", body: form })
      : await api<Project>("/research/projects", { body: form });
    setProject(p);
    await loadProjects();
    setSaved("Project saved to the database.");
    return p;
  });

  const runFeatures = () => dataset && act.run(async () => {
    setFeatures(await api(`/datasets/${dataset.id}/features?target=${encodeURIComponent(train.target)}`));
  });

  const runTraining = () => act.run(async () => {
    if (!dataset) throw new Error("Link a dataset to this project first.");
    const p = project || (await save());
    if (!p) return;
    const e = await api<Experiment>(`/datasets/${dataset.id}/train`, { body: { ...train, exclude_features: exclude, project_id: p.id } });
    setLatest(e);
    setExperiments((x) => [e, ...x]);
  });

  const runEval = () => act.run(async () => {
    const split = (s: string) => s.split(",").map((v) => v.trim()).filter(Boolean);
    setEvalOut(await api("/datasets/evaluate", { body: { actual: split(evalIn.actual), predicted: split(evalIn.predicted) } }));
  });

  const genReport = () => report.run(async () => {
    const p = project || (await save());
    if (!p) return;
    const updated = await api<Project>(`/research/projects/${p.id}/report`, { method: "POST" });
    setProject(updated);
  });

  const p = dataset?.profile;
  const filled = [form.topic, form.field, form.objectives, form.notes, form.dataset_id, experiments.length ? "x" : "", project?.report].filter(Boolean).length;
  const progress = Math.round((filled / 7) * 100);
  const modelOptions = models ? (train.task === "regression" ? models.regression : train.task === "classification" ? models.classification : { ...models.regression, ...models.classification }) : {};

  return (
    <>
      <PageIntro eyebrow="THESIS & PROJECT" title="Research Workspace" text="Plan your research, link a dataset, train real machine-learning models in Python, and let the AI draft your report." />

      <div className="panel rw-hero">
        <div>
          <span className="rw-kicker">RESEARCH STUDIO</span>
          <h3>{form.topic || "Your Research Project"}</h3>
          <div className="row">
            <select className="select-inline" style={{ margin: 0 }} value={project?.id || ""} onChange={(e) => { const x = projects.find((q) => q.id === e.target.value); if (x) select(x); }}>
              <option value="" disabled>{projects.length ? "Open a project" : "No saved projects"}</option>
              {projects.map((q) => <option key={q.id} value={q.id}>{q.topic || "(untitled)"}</option>)}
            </select>
            <button className="btn btn-outline btn-small" onClick={newProject}>+ New project</button>
          </div>
        </div>
        <span className="rw-status">{form.status}</span>
      </div>

      <div className="rw-stat-grid">
        <div className="rw-stat"><span>Dataset rows</span><strong>{p?.n_rows ?? 0}</strong><small>Linked dataset</small></div>
        <div className="rw-stat"><span>Dataset columns</span><strong>{p?.n_columns ?? 0}</strong><small>Available variables</small></div>
        <div className="rw-stat"><span>Experiments</span><strong>{experiments.length}</strong><small>Models trained</small></div>
        <div className="rw-stat"><span>Research progress</span><strong>{progress}%</strong><small>Completed sections</small></div>
      </div>

      <div className="rw-section-heading"><div><span className="rw-kicker">01 / PROJECT</span><h3>Research Details</h3></div></div>
      <div className="panel rw-panel">
        <div className="rw-form-grid">
          <div className="rw-span-2"><label>Research title / topic</label><input value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} placeholder="Enter your research title" /></div>
          <div><label>Research field</label><input value={form.field} onChange={(e) => setForm({ ...form, field: e.target.value })} placeholder="e.g. Data Science, Biology, Business" /></div>
          <div><label>Project status</label><select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></div>
          <div className="rw-span-2"><label>Research objectives (one per line)</label><textarea rows={4} value={form.objectives} onChange={(e) => setForm({ ...form, objectives: e.target.value })} /></div>
          <div className="rw-span-2"><label>Research notes / hypothesis</label><textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
          <div className="rw-span-2"><label>Linked dataset</label>
            <select value={form.dataset_id || ""} onChange={(e) => setForm({ ...form, dataset_id: e.target.value || null })}>
              <option value="">— none —</option>
              {datasets.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.n_rows}×{d.n_columns})</option>)}
            </select>
            <p className="rw-note">Upload and clean datasets in the <Link href="/dataset-lab" style={{ color: "var(--primary)" }}>Dataset Analyzer</Link>.</p>
          </div>
        </div>
        <div className="rw-actions"><button className="btn btn-primary" onClick={save} disabled={act.busy}>Save Project</button><span className="rw-inline-message">{saved}</span></div>
      </div>

      <div className="rw-section-heading"><div><span className="rw-kicker">02 / VARIABLE ANALYSIS</span><h3>Feature Selection</h3></div></div>
      <div className="panel rw-panel">
        <p className="rw-description">Ranks features by mutual information with the target (works for numeric and categorical variables).</p>
        <button className="btn btn-primary" onClick={runFeatures} disabled={!dataset || act.busy}>Rank Features</button>
        {features && (
          <div className="table-scroll" style={{ marginTop: 12 }}>
            <p className="muted" style={{ padding: "8px 10px", margin: 0 }}>Method: {features.method}</p>
            <table className="data-table"><thead><tr><th>#</th><th>Feature</th><th>Mutual information</th><th>Correlation with target</th><th>Variance</th></tr></thead>
              <tbody>{features.features.map((f, i) => <tr key={String(f.feature)}><td>{i + 1}</td><td>{String(f.feature)}</td>
                <td>{typeof f.mutual_information === "number" ? num(f.mutual_information) : "—"}</td>
                <td>{typeof f.correlation_with_target === "number" ? num(f.correlation_with_target) : "—"}</td>
                <td>{typeof f.variance === "number" ? num(f.variance) : "—"}</td></tr>)}</tbody></table>
          </div>
        )}
      </div>

      <div className="rw-section-heading"><div><span className="rw-kicker">03 / MODEL EXPERIMENTS</span><h3>Machine Learning (scikit-learn)</h3></div></div>
      <div className="panel rw-panel">
        <div className="rw-form-grid">
          <div><label>Target variable</label>
            <select value={train.target} onChange={(e) => setTrain({ ...train, target: e.target.value })} disabled={!p}>
              {!p && <option>Link a dataset first</option>}
              {p?.columns.map((c) => <option key={c.name}>{c.name}</option>)}
            </select>
          </div>
          <div><label>Task</label>
            <select value={train.task} onChange={(e) => setTrain({ ...train, task: e.target.value })}>
              <option value="auto">Auto-detect</option><option value="classification">Classification</option><option value="regression">Regression</option>
            </select>
          </div>
          <div><label>Model</label>
            <select value={train.model} onChange={(e) => setTrain({ ...train, model: e.target.value })}>
              {Object.entries(modelOptions).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div><label>Test set (%)</label>
            <select value={train.test_size} onChange={(e) => setTrain({ ...train, test_size: Number(e.target.value) })}>
              {[20, 25, 30].map((v) => <option key={v} value={v}>{v}%</option>)}
            </select>
          </div>
        </div>
        {p && (
          <div style={{ marginTop: 10 }}>
            <label>Exclude features (e.g. IDs or columns derived from the target)</label>
            <div className="row">
              {p.columns.filter((c) => c.name !== train.target).map((c) => (
                <label key={c.name} className="check">
                  <input type="checkbox" checked={exclude.includes(c.name)}
                    onChange={(ev) => setExclude(ev.target.checked ? [...exclude, c.name] : exclude.filter((x) => x !== c.name))} />
                  {c.name}
                </label>
              ))}
            </div>
          </div>
        )}
        <div className="rw-actions"><button className="btn btn-primary" onClick={runTraining} disabled={!dataset || act.busy}>{act.busy ? "Training…" : "Train Model"}</button>
          <span className="rw-inline-message">Pipeline: median/mode imputation → scaling + one-hot encoding → model; evaluated on a held-out test set.</span></div>
        {act.error && <p className="error-text">{act.error}</p>}
        {latest && <ExperimentResult e={latest} />}
        {experiments.length > 0 && (
          <>
            <h4 style={{ marginTop: 20 }}>Experiment history</h4>
            <div className="table-scroll"><table className="data-table">
              <thead><tr><th>Date</th><th>Model</th><th>Target</th><th>Main metric</th><th /></tr></thead>
              <tbody>{experiments.map((e) => (
                <tr key={e.id}><td>{new Date(e.created_at).toLocaleString()}</td><td>{e.results.model_label}</td><td>{e.target}</td>
                  <td>{e.task_type === "classification" ? `accuracy ${num(e.results.metrics.accuracy)}` : `R² ${num(e.results.metrics.r2)}`}</td>
                  <td><button className="btn btn-outline btn-small" onClick={() => setLatest(e)}>View</button></td></tr>
              ))}</tbody>
            </table></div>
          </>
        )}
      </div>

      <div className="rw-section-heading"><div><span className="rw-kicker">04 / EVALUATION</span><h3>Evaluate Your Own Predictions</h3></div></div>
      <div className="panel rw-panel">
        <div className="rw-form-grid">
          <div><label>Actual values (comma separated)</label><textarea rows={3} value={evalIn.actual} onChange={(e) => setEvalIn({ ...evalIn, actual: e.target.value })} placeholder="A, B, A, C" /></div>
          <div><label>Predicted values (comma separated)</label><textarea rows={3} value={evalIn.predicted} onChange={(e) => setEvalIn({ ...evalIn, predicted: e.target.value })} placeholder="A, B, C, C" /></div>
        </div>
        <button className="btn btn-primary" onClick={runEval}>Calculate Evaluation Metrics</button>
        {evalOut && <Output><KeyValueTable rows={Object.entries(evalOut).map(([k, v]) => [METRIC_LABELS[k] || k, typeof v === "number" ? num(v) : String(v ?? "—")])} /></Output>}
      </div>

      <div className="rw-section-heading"><div><span className="rw-kicker">05 / DOCUMENTATION</span><h3>AI Research Report</h3></div></div>
      <div className="panel rw-panel">
        <p className="rw-description">The AI engine drafts a structured report from your project details, dataset profile and experiment metrics. A copy is saved to S3.</p>
        <div className="rw-actions">
          <button className="btn btn-primary" onClick={genReport} disabled={report.busy}>{report.busy ? "Writing…" : "Generate Report"}</button>
          {project?.report && <button className="btn btn-outline" onClick={() => download(`/research/projects/${project.id}/report.md`, "research-report.md")}>Download .md</button>}
        </div>
        {report.error && <p className="error-text">{report.error}</p>}
        {project?.report && <div className="rw-report-preview"><Markdown>{project.report}</Markdown></div>}
      </div>
    </>
  );
}
