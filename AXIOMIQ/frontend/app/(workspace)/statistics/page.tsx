"use client";

import { useState } from "react";
import { KeyValueTable, Output, PageIntro } from "@/components/ui";
import { format, mean, median, parseNumbers, pearson, stdDev, variance } from "@/lib/math";

export default function Statistics() {
  const [input, setInput] = useState("");
  const [stats, setStats] = useState<React.ReactNode>("Your statistical results will appear here.");
  const [x, setX] = useState("");
  const [y, setY] = useState("");
  const [corr, setCorr] = useState<React.ReactNode>("Correlation result will appear here.");

  const calc = () => {
    try {
      const a = parseNumbers(input);
      const sorted = [...a].sort((p, q) => p - q);
      const counts = new Map<number, number>();
      a.forEach((n) => counts.set(n, (counts.get(n) || 0) + 1));
      const max = Math.max(...counts.values());
      const modes = [...counts].filter(([, c]) => c === max).map(([n]) => n);
      setStats(<>
        <h4>Statistical Results</h4>
        <KeyValueTable rows={[
          ["Count", a.length], ["Sum", format(a.reduce((p, q) => p + q, 0))], ["Mean", format(mean(a))],
          ["Median", format(median(a))], ["Mode", max === 1 ? "No repeated mode" : modes.join(", ")],
          ["Minimum", format(sorted[0])], ["Maximum", format(sorted[sorted.length - 1])],
          ["Range", format(sorted[sorted.length - 1] - sorted[0])],
          ["Population Variance", format(variance(a))], ["Population Standard Deviation", format(stdDev(a))],
          ["Sample Standard Deviation", a.length > 1 ? format(Math.sqrt(variance(a) * a.length / (a.length - 1))) : "—"],
        ]} />
      </>);
    } catch (e) { setStats(<span className="error-text">{(e as Error).message}</span>); }
  };

  const correlate = () => {
    try {
      const r = pearson(parseNumbers(x), parseNumbers(y));
      const strength = Math.abs(r) >= 0.7 ? "Strong" : Math.abs(r) >= 0.3 ? "Moderate" : "Weak";
      setCorr(<><h4>Pearson Correlation</h4><p><strong>r = {format(r)}</strong></p><p>{strength} {r >= 0 ? "positive" : "negative"} correlation. r² = {format(r * r)}</p></>);
    } catch (e) { setCorr(<span className="error-text">{(e as Error).message}</span>); }
  };

  return (
    <>
      <PageIntro eyebrow="DESCRIPTIVE STATISTICS" title="Statistics Calculator" text="Calculate important statistical measures from your dataset." />
      <div className="panel">
        <h3>Descriptive Statistics</h3>
        <label>Enter numbers (comma or space separated)</label>
        <textarea rows={3} value={input} onChange={(e) => setInput(e.target.value)} placeholder="10, 20, 30, 40, 50" />
        <button className="btn btn-primary" onClick={calc}>Calculate Statistics</button>
        <Output>{stats}</Output>
      </div>
      <div className="panel">
        <h3>Correlation Analysis</h3>
        <div className="two-columns">
          <div><label>Variable X</label><textarea rows={3} value={x} onChange={(e) => setX(e.target.value)} placeholder="1, 2, 3, 4, 5" /></div>
          <div><label>Variable Y</label><textarea rows={3} value={y} onChange={(e) => setY(e.target.value)} placeholder="2, 4, 6, 8, 10" /></div>
        </div>
        <button className="btn btn-primary" onClick={correlate}>Calculate Correlation</button>
        <Output>{corr}</Output>
      </div>
    </>
  );
}
