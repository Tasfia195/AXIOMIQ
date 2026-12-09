"use client";

import { useState } from "react";
import { Output, PageIntro } from "@/components/ui";
import { counting, format, parseNumber } from "@/lib/math";

type Node = React.ReactNode;
const err = (e: unknown) => <span className="error-text">{(e as Error).message}</span>;

export default function Probability() {
  const [f, setF] = useState(""); const [t, setT] = useState("");
  const [basic, setBasic] = useState<Node>("P(A) = Favorable / Total");
  const [n, setN] = useState(""); const [r, setR] = useState("");
  const [count, setCount] = useState<Node>("Result will appear here.");
  const [bn, setBn] = useState(""); const [bk, setBk] = useState(""); const [bp, setBp] = useState("");
  const [binom, setBinom] = useState<Node>("P(X=k) will appear here.");

  const runBasic = () => {
    try {
      const fv = parseNumber(f), tv = parseNumber(t);
      if (fv < 0 || tv <= 0 || fv > tv) throw new Error("Use valid outcomes: 0 ≤ favorable ≤ total.");
      const p = fv / tv;
      setBasic(<><h4>Probability = {format(p)}</h4><p>{format(p * 100)}%</p><p>P(A) = Favorable Outcomes / Total Outcomes</p></>);
    } catch (e) { setBasic(err(e)); }
  };
  const runCount = (perm: boolean) => {
    try {
      const v = counting(parseNumber(n), parseNumber(r), perm);
      setCount(<><h4>{perm ? "Permutation (nPr)" : "Combination (nCr)"}</h4><p>Result: <strong>{format(v)}</strong></p></>);
    } catch (e) { setCount(err(e)); }
  };
  const runBinom = () => {
    try {
      const nv = parseNumber(bn), kv = parseNumber(bk), pv = parseNumber(bp);
      if (!Number.isInteger(nv) || !Number.isInteger(kv) || nv < 0 || nv > 170 || kv < 0 || kv > nv || pv < 0 || pv > 1) {
        throw new Error("Use valid n, k and probability (0 ≤ p ≤ 1).");
      }
      const res = counting(nv, kv, false) * pv ** kv * (1 - pv) ** (nv - kv);
      setBinom(<><h4>Binomial Probability</h4><p>P(X = {kv}) = <strong>{format(res)}</strong></p><p>{format(res * 100)}%</p></>);
    } catch (e) { setBinom(err(e)); }
  };

  return (
    <>
      <PageIntro eyebrow="PROBABILITY THEORY" title="Probability Calculator" text="Calculate probability, permutations, combinations and binomial probability." />
      <div className="panel">
        <h3>Basic Probability</h3>
        <div className="two-columns">
          <div><label>Favorable Outcomes</label><input type="number" value={f} onChange={(e) => setF(e.target.value)} placeholder="3" /></div>
          <div><label>Total Outcomes</label><input type="number" value={t} onChange={(e) => setT(e.target.value)} placeholder="6" /></div>
        </div>
        <button className="btn btn-primary" onClick={runBasic}>Calculate Probability</button>
        <Output>{basic}</Output>
      </div>
      <div className="panel">
        <h3>Permutation &amp; Combination</h3>
        <div className="two-columns">
          <div><label>n</label><input type="number" value={n} onChange={(e) => setN(e.target.value)} placeholder="5" /></div>
          <div><label>r</label><input type="number" value={r} onChange={(e) => setR(e.target.value)} placeholder="2" /></div>
        </div>
        <div className="button-row">
          <button className="btn btn-primary" onClick={() => runCount(true)}>Permutation</button>
          <button className="btn btn-outline" onClick={() => runCount(false)}>Combination</button>
        </div>
        <Output>{count}</Output>
      </div>
      <div className="panel">
        <h3>Binomial Probability</h3>
        <div className="three-columns">
          <div><label>Trials (n)</label><input type="number" value={bn} onChange={(e) => setBn(e.target.value)} placeholder="5" /></div>
          <div><label>Successes (k)</label><input type="number" value={bk} onChange={(e) => setBk(e.target.value)} placeholder="2" /></div>
          <div><label>Probability (p)</label><input type="number" step="0.01" value={bp} onChange={(e) => setBp(e.target.value)} placeholder="0.5" /></div>
        </div>
        <button className="btn btn-primary" onClick={runBinom}>Calculate</button>
        <Output>{binom}</Output>
      </div>
    </>
  );
}
