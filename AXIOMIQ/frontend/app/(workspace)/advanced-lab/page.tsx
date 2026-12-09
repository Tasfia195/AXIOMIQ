"use client";

import { useState } from "react";
import { Output, PageIntro } from "@/components/ui";
import { format, linearRegression, parseNumber, parseNumbers } from "@/lib/math";

type Node = React.ReactNode;
const err = (e: unknown) => <span className="error-text">{(e as Error).message}</span>;

/** Standard normal CDF (Abramowitz–Stegun 7.1.26 approximation of erf). */
function phi(z: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

export default function ResearchLabs() {
  const [rx, setRx] = useState("1,2,3,4,5"); const [ry, setRy] = useState("2,4,5,4,6");
  const [reg, setReg] = useState<Node>("Slope, intercept and R² will appear here.");
  const [ci, setCi] = useState({ mean: "50", sd: "10", n: "100", z: "1.96" });
  const [ciOut, setCiOut] = useState<Node>("Confidence interval will appear here.");
  const [nv, setNv] = useState({ x: "60", mean: "50", sd: "10" });
  const [nOut, setNOut] = useState<Node>("Z-score will appear here.");

  const runReg = () => { try {
    const { slope, intercept, r2 } = linearRegression(parseNumbers(rx), parseNumbers(ry));
    setReg(<><h4>Linear Regression Results</h4><p>Slope: {format(slope)}</p><p>Intercept: {format(intercept)}</p>
      <p>Equation: y = {format(slope)}x + {format(intercept)}</p><p>R²: {format(r2)}</p></>);
  } catch (e) { setReg(err(e)); } };
  const runCi = () => { try {
    const m = parseNumber(ci.mean), sd = parseNumber(ci.sd), n = parseNumber(ci.n), z = parseNumber(ci.z);
    if (sd < 0 || n <= 0) throw new Error("Standard deviation must be non-negative and sample size positive.");
    const se = sd / Math.sqrt(n), margin = z * se;
    setCiOut(<><h4>Confidence Interval</h4><p>Standard Error: {format(se)}</p><p>Margin of Error: {format(margin)}</p>
      <p>Lower Limit: {format(m - margin)}</p><p>Upper Limit: {format(m + margin)}</p>
      <p>Assumes a known population SD or a suitable large-sample normal approximation.</p></>);
  } catch (e) { setCiOut(err(e)); } };
  const runNormal = () => { try {
    const x = parseNumber(nv.x), m = parseNumber(nv.mean), sd = parseNumber(nv.sd);
    if (sd <= 0) throw new Error("Standard deviation must be greater than zero.");
    const z = (x - m) / sd;
    setNOut(<><h4>Normal Distribution</h4><p>Z-score = (x − μ) / σ</p><p>Z = <strong>{format(z)}</strong></p>
      <p>The value is {format(Math.abs(z))} standard deviations {z >= 0 ? "above" : "below"} the mean.</p>
      <p>P(X ≤ {x}) ≈ {format(phi(z))} &nbsp;|&nbsp; P(X &gt; {x}) ≈ {format(1 - phi(z))}</p></>);
  } catch (e) { setNOut(err(e)); } };

  return (
    <>
      <PageIntro eyebrow="RESEARCH LABS" title="Advanced Research Labs" text="Regression, confidence intervals and the normal distribution." />
      <div className="panel">
        <h3>Linear Regression Lab</h3>
        <label>X values (comma separated)</label><input value={rx} onChange={(e) => setRx(e.target.value)} />
        <label>Y values (comma separated)</label><input value={ry} onChange={(e) => setRy(e.target.value)} />
        <button className="btn btn-primary" onClick={runReg}>Calculate Regression</button>
        <Output>{reg}</Output>
      </div>
      <div className="panel">
        <h3>Confidence Interval Calculator</h3>
        <div className="two-columns">
          <div><label>Sample Mean</label><input type="number" value={ci.mean} onChange={(e) => setCi({ ...ci, mean: e.target.value })} /></div>
          <div><label>Standard Deviation</label><input type="number" value={ci.sd} onChange={(e) => setCi({ ...ci, sd: e.target.value })} /></div>
          <div><label>Sample Size</label><input type="number" value={ci.n} onChange={(e) => setCi({ ...ci, n: e.target.value })} /></div>
          <div><label>Confidence Level</label>
            <select value={ci.z} onChange={(e) => setCi({ ...ci, z: e.target.value })}>
              <option value="1.645">90%</option><option value="1.96">95%</option><option value="2.576">99%</option>
            </select>
          </div>
        </div>
        <button className="btn btn-primary" onClick={runCi}>Calculate Interval</button>
        <Output>{ciOut}</Output>
      </div>
      <div className="panel">
        <h3>Normal Distribution</h3>
        <div className="two-columns">
          <div><label>Value (x)</label><input type="number" value={nv.x} onChange={(e) => setNv({ ...nv, x: e.target.value })} /></div>
          <div><label>Mean (μ)</label><input type="number" value={nv.mean} onChange={(e) => setNv({ ...nv, mean: e.target.value })} /></div>
          <div><label>Standard Deviation (σ)</label><input type="number" value={nv.sd} onChange={(e) => setNv({ ...nv, sd: e.target.value })} /></div>
        </div>
        <button className="btn btn-primary" onClick={runNormal}>Calculate Z-Score</button>
        <Output>{nOut}</Output>
      </div>
    </>
  );
}
