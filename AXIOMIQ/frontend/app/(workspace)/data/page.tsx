"use client";

import { useState } from "react";
import { Output, PageIntro } from "@/components/ui";
import { format, iqr, mean, parseNumber, parseNumbers, stdDev } from "@/lib/math";

type Node = React.ReactNode;
const err = (e: unknown) => <span className="error-text">{(e as Error).message}</span>;

export default function DataTools() {
  const [data, setData] = useState("");
  const [out, setOut] = useState<Node>("Data results will appear here.");
  const [rows, setRows] = useState(""); const [missing, setMissing] = useState(""); const [pct, setPct] = useState(80);
  const [split, setSplit] = useState<Node>("Split results will appear here.");
  const [cats, setCats] = useState("");
  const [enc, setEnc] = useState<Node>("Encoding results will appear here.");

  const minMax = () => { try {
    const a = parseNumbers(data), min = Math.min(...a), max = Math.max(...a);
    const r = max === min ? a.map(() => 0) : a.map((n) => (n - min) / (max - min));
    setOut(<><h4>Min-Max Scaled Values</h4><p>{r.map(format).join(", ")}</p><p>Range: 0 to 1</p></>);
  } catch (e) { setOut(err(e)); } };
  const zScore = () => { try {
    const a = parseNumbers(data), m = mean(a), sd = stdDev(a);
    if (sd === 0) throw new Error("Z-score cannot be calculated when all values are equal.");
    setOut(<><h4>Z-Score Values</h4><p>{a.map((n) => format((n - m) / sd)).join(", ")}</p><p>Mean: {format(m)} | SD: {format(sd)}</p></>);
  } catch (e) { setOut(err(e)); } };
  const outliers = () => { try {
    const r = iqr(parseNumbers(data));
    setOut(<><h4>IQR Outlier Detection</h4><p>Q1: {format(r.q1)} | Q3: {format(r.q3)}</p><p>IQR: {format(r.iqr)}</p>
      <p>Lower limit: {format(r.low)} | Upper limit: {format(r.high)}</p><p>Outliers: {r.outliers.length ? r.outliers.join(", ") : "None detected"}</p></>);
  } catch (e) { setOut(err(e)); } };
  const doSplit = () => { try {
    const total = parseNumber(rows), miss = parseNumber(missing);
    if (total <= 0 || miss < 0 || miss > total) throw new Error("Enter valid row counts.");
    const usable = total - miss, train = Math.floor((usable * pct) / 100);
    setSplit(<><h4>Dataset Split</h4><p>Total rows: {total}</p><p>Missing rows: {miss}</p><p>Usable rows: {usable}</p>
      <p>Training rows ({pct}%): {train}</p><p>Testing rows ({100 - pct}%): {usable - train}</p></>);
  } catch (e) { setSplit(err(e)); } };
  const categories = () => {
    const a = cats.split(",").map((s) => s.trim()).filter(Boolean);
    if (!a.length) throw new Error("Enter at least one category.");
    return a;
  };
  const label = () => { try {
    const a = categories(), uniq = [...new Set(a)], map = Object.fromEntries(uniq.map((v, i) => [v, i]));
    setEnc(<><h4>Label Encoding</h4><p>{JSON.stringify(map)}</p><p>Encoded: {a.map((v) => map[v]).join(", ")}</p></>);
  } catch (e) { setEnc(err(e)); } };
  const oneHot = () => { try {
    const a = categories(), uniq = [...new Set(a)];
    setEnc(<><h4>One-Hot Encoding</h4><p>Categories: {uniq.join(", ")}</p>
      <table><thead><tr><th>value</th>{uniq.map((u) => <th key={u}>{u}</th>)}</tr></thead>
      <tbody>{a.map((v, i) => <tr key={i}><td>{v}</td>{uniq.map((c) => <td key={c}>{c === v ? 1 : 0}</td>)}</tr>)}</tbody></table></>);
  } catch (e) { setEnc(err(e)); } };

  return (
    <>
      <PageIntro eyebrow="DATA PREPROCESSING" title="Data Science Tools" text="Prepare and transform numerical data for analysis and machine learning." />
      <div className="panel">
        <h3>Scaling &amp; Outliers</h3>
        <label>Numerical data</label>
        <textarea rows={3} value={data} onChange={(e) => setData(e.target.value)} placeholder="10, 20, 30, 40, 50" />
        <div className="button-row">
          <button className="btn btn-primary" onClick={minMax}>Min-Max Scaling</button>
          <button className="btn btn-outline" onClick={zScore}>Z-Score Scaling</button>
          <button className="btn btn-outline" onClick={outliers}>Detect Outliers</button>
        </div>
        <Output>{out}</Output>
      </div>
      <div className="panel">
        <h3>Train / Test Split Planner</h3>
        <div className="two-columns">
          <div><label>Total Rows</label><input type="number" value={rows} onChange={(e) => setRows(e.target.value)} placeholder="1000" /></div>
          <div><label>Missing Rows</label><input type="number" value={missing} onChange={(e) => setMissing(e.target.value)} placeholder="20" /></div>
        </div>
        <label>Training Percentage: <strong>{pct}%</strong></label>
        <input type="range" min={50} max={95} value={pct} onChange={(e) => setPct(Number(e.target.value))} />
        <button className="btn btn-primary" onClick={doSplit}>Calculate Dataset Split</button>
        <Output>{split}</Output>
      </div>
      <div className="panel">
        <h3>Categorical Encoding</h3>
        <label>Categories (comma separated)</label>
        <input value={cats} onChange={(e) => setCats(e.target.value)} placeholder="Red, Blue, Green, Red" />
        <div className="button-row">
          <button className="btn btn-primary" onClick={label}>Label Encoding</button>
          <button className="btn btn-outline" onClick={oneHot}>One-Hot Encoding</button>
        </div>
        <Output>{enc}</Output>
      </div>
    </>
  );
}
