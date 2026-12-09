"use client";

import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
} from "chart.js";
import { Bar } from "react-chartjs-2";

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend);
ChartJS.defaults.color = "#9eafa8";
ChartJS.defaults.borderColor = "rgba(114,195,170,0.12)";
ChartJS.defaults.font.family = "Inter, sans-serif";

const TEAL = "#19d6b0";
const COPPER = "#d99a64";

const fmt = (n: number) => (Math.abs(n) >= 1000 ? n.toFixed(0) : Number(n.toPrecision(3)).toString());

export function HistogramChart({ counts, edges, label }: { counts: number[]; edges: number[]; label: string }) {
  const labels = counts.map((_, i) => `${fmt(edges[i])}–${fmt(edges[i + 1])}`);
  return (
    <div className="chart-box">
      <Bar
        data={{ labels, datasets: [{ label, data: counts, backgroundColor: TEAL, borderRadius: 4, barPercentage: 1, categoryPercentage: 0.95 }] }}
        options={{ responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, title: { display: true, text: "Count" } } } }}
      />
    </div>
  );
}

export function HorizontalBars({ labels, values, label, color = TEAL }: { labels: string[]; values: number[]; label: string; color?: string }) {
  return (
    <div className="chart-box" style={{ height: Math.max(180, labels.length * 26 + 60) }}>
      <Bar
        data={{ labels, datasets: [{ label, data: values, backgroundColor: color, borderRadius: 4 }] }}
        options={{ indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }}
      />
    </div>
  );
}

export function ValueBars({ values, label }: { values: number[]; label: string }) {
  return (
    <div className="chart-box">
      <Bar
        data={{ labels: values.map((_, i) => `#${i + 1}`), datasets: [{ label, data: values, backgroundColor: COPPER, borderRadius: 4 }] }}
        options={{ responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }}
      />
    </div>
  );
}

/** Correlation heatmap drawn as an HTML table (teal = positive, copper = negative). */
export function CorrelationHeatmap({ columns, matrix }: { columns: string[]; matrix: (number | null)[][] }) {
  const cell = (v: number | null) => {
    if (v === null) return { background: "transparent" };
    const a = Math.min(1, Math.abs(v));
    return { background: v >= 0 ? `rgba(25,214,176,${a * 0.85})` : `rgba(217,154,100,${a * 0.85})`, color: a > 0.55 ? "#09241c" : undefined };
  };
  return (
    <div className="table-scroll" style={{ marginTop: 14 }}>
      <table className="cm">
        <thead>
          <tr>
            <th />
            {columns.map((c) => <th key={c} title={c}>{c.slice(0, 10)}</th>)}
          </tr>
        </thead>
        <tbody>
          {matrix.map((row, i) => (
            <tr key={columns[i]}>
              <th style={{ textAlign: "left" }}>{columns[i].slice(0, 14)}</th>
              {row.map((v, j) => <td key={j} style={cell(v)}>{v === null ? "–" : v.toFixed(2)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
