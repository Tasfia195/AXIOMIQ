"use client";

import { useState } from "react";
import { Output, PageIntro } from "@/components/ui";
import { format, parseMatrix, parseNumbers } from "@/lib/math";

const MatrixTable = ({ m }: { m: number[][] }) => (
  <table><tbody>{m.map((row, i) => <tr key={i}>{row.map((n, j) => <td key={j}>{format(n)}</td>)}</tr>)}</tbody></table>
);

function determinant(m: number[][]): number {
  const n = m.length;
  if (n === 1) return m[0][0];
  if (n === 2) return m[0][0] * m[1][1] - m[0][1] * m[1][0];
  return m[0].reduce((sum, v, j) => sum + (j % 2 ? -1 : 1) * v * determinant(m.slice(1).map((r) => r.filter((_, k) => k !== j))), 0);
}

export default function Matrix() {
  const [a, setA] = useState("1, 2\n3, 4");
  const [b, setB] = useState("5, 6\n7, 8");
  const [out, setOut] = useState<React.ReactNode>("Matrix result will appear here.");
  const [va, setVa] = useState("1, 2, 3");
  const [vb, setVb] = useState("4, 5, 6");
  const [vout, setVout] = useState<React.ReactNode>("Result will appear here.");

  const op = (kind: string) => {
    try {
      const A = parseMatrix(a);
      if (kind === "transpose") return setOut(<><h4>Transpose of A</h4><MatrixTable m={A[0].map((_, i) => A.map((r) => r[i]))} /></>);
      if (kind === "determinant") {
        if (A.length !== A[0].length || A.length > 6) throw new Error("Determinant needs a square matrix (up to 6×6).");
        return setOut(<><h4>Determinant of A</h4><strong>{format(determinant(A))}</strong></>);
      }
      const B = parseMatrix(b);
      let R: number[][];
      if (kind === "multiply") {
        if (A[0].length !== B.length) throw new Error("Columns of A must equal rows of B.");
        R = A.map((row) => B[0].map((_, j) => row.reduce((s, n, k) => s + n * B[k][j], 0)));
      } else {
        if (A.length !== B.length || A[0].length !== B[0].length) throw new Error("Matrices must have the same dimensions.");
        R = A.map((row, i) => row.map((n, j) => (kind === "add" ? n + B[i][j] : n - B[i][j])));
      }
      setOut(<><h4>Result</h4><MatrixTable m={R} /></>);
    } catch (e) { setOut(<span className="error-text">{(e as Error).message}</span>); }
  };

  const vector = () => {
    try {
      const x = parseNumbers(va), y = parseNumbers(vb);
      if (x.length !== y.length) throw new Error("Both vectors must have equal dimensions.");
      const dot = x.reduce((s, n, i) => s + n * y[i], 0);
      const nx = Math.hypot(...x), ny = Math.hypot(...y);
      const cos = nx && ny ? dot / (nx * ny) : NaN;
      setVout(<><h4>Dot Product</h4><strong>{format(dot)}</strong><p>|A| = {format(nx)}, |B| = {format(ny)}, cos θ = {format(cos)}</p></>);
    } catch (e) { setVout(<span className="error-text">{(e as Error).message}</span>); }
  };

  return (
    <>
      <PageIntro eyebrow="LINEAR ALGEBRA" title="Matrix & Vector Calculator" text="Perform common matrix and vector operations." />
      <div className="panel">
        <h3>Matrix Operations</h3>
        <div className="two-columns">
          <div><label>Matrix A (row by row)</label><textarea rows={3} value={a} onChange={(e) => setA(e.target.value)} /></div>
          <div><label>Matrix B (row by row)</label><textarea rows={3} value={b} onChange={(e) => setB(e.target.value)} /></div>
        </div>
        <div className="button-row">
          <button className="btn btn-primary" onClick={() => op("add")}>A + B</button>
          <button className="btn btn-outline" onClick={() => op("subtract")}>A − B</button>
          <button className="btn btn-outline" onClick={() => op("multiply")}>A × B</button>
          <button className="btn btn-outline" onClick={() => op("determinant")}>Determinant A</button>
          <button className="btn btn-outline" onClick={() => op("transpose")}>Transpose A</button>
        </div>
        <Output>{out}</Output>
      </div>
      <div className="panel">
        <h3>Vector Operations</h3>
        <div className="two-columns">
          <div><label>Vector A</label><input value={va} onChange={(e) => setVa(e.target.value)} /></div>
          <div><label>Vector B</label><input value={vb} onChange={(e) => setVb(e.target.value)} /></div>
        </div>
        <button className="btn btn-primary" onClick={vector}>Calculate Dot Product</button>
        <Output>{vout}</Output>
      </div>
    </>
  );
}
