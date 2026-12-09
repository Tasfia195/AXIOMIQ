"use client";

import { useState } from "react";
import { KeyValueTable, Output, PageIntro } from "@/components/ui";
import { format, parseNumber } from "@/lib/math";

export default function Metrics() {
  const [v, setV] = useState({ tp: "80", fp: "10", fn: "5", tn: "105" });
  const [out, setOut] = useState<React.ReactNode>("Your model performance will appear here.");

  const evaluate = () => {
    try {
      const tp = parseNumber(v.tp), fp = parseNumber(v.fp), fn = parseNumber(v.fn), tn = parseNumber(v.tn);
      if ([tp, fp, fn, tn].some((n) => n < 0)) throw new Error("Values cannot be negative.");
      const total = tp + fp + fn + tn;
      if (!total) throw new Error("Enter at least one observation.");
      const accuracy = (tp + tn) / total;
      const precision = tp + fp ? tp / (tp + fp) : 0;
      const recall = tp + fn ? tp / (tp + fn) : 0;
      const f1 = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
      const specificity = tn + fp ? tn / (tn + fp) : 0;
      const pct = (x: number) => `${format(x * 100)}%`;
      setOut(<><h4>Model Evaluation Results</h4><KeyValueTable rows={[
        ["Accuracy", pct(accuracy)], ["Precision", pct(precision)], ["Recall", pct(recall)],
        ["F1 Score", pct(f1)], ["Specificity", pct(specificity)], ["Total Samples", total],
      ]} /></>);
    } catch (e) { setOut(<span className="error-text">{(e as Error).message}</span>); }
  };

  const field = (key: keyof typeof v, label: string) => (
    <div className="metric-input"><label>{label}</label><input type="number" min={0} value={v[key]} onChange={(e) => setV({ ...v, [key]: e.target.value })} /></div>
  );

  return (
    <>
      <PageIntro eyebrow="MACHINE LEARNING" title="ML Classification Metrics" text="Evaluate your classification model using a confusion matrix." />
      <div className="panel">
        <h3>Confusion Matrix</h3>
        <div className="metrics-grid">
          {field("tp", "True Positive (TP)")}{field("fp", "False Positive (FP)")}
          {field("fn", "False Negative (FN)")}{field("tn", "True Negative (TN)")}
        </div>
        <button className="btn btn-primary" onClick={evaluate}>Evaluate Model</button>
        <Output>{out}</Output>
      </div>
    </>
  );
}
