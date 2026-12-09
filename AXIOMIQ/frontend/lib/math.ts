/* Pure maths helpers ported from the original script.js (instant, client-side tools). */

export function parseNumbers(value: string): number[] {
  const values = value.split(/[\s,]+/).filter(Boolean).map(Number);
  if (!values.length || values.some((n) => !Number.isFinite(n))) {
    throw new Error("Please enter valid numbers separated by commas.");
  }
  return values;
}

export function parseNumber(value: string | number): number {
  const n = Number(value);
  if (String(value).trim() === "" || !Number.isFinite(n)) throw new Error("Please enter a valid number.");
  return n;
}

export function format(n: number): string {
  if (!Number.isFinite(n)) return "Undefined";
  return Number(n.toFixed(8)).toString();
}

export const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;

export function median(a: number[]): number {
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function variance(a: number[]): number {
  const m = mean(a);
  return a.reduce((sum, n) => sum + (n - m) ** 2, 0) / a.length;
}

export const stdDev = (a: number[]) => Math.sqrt(variance(a));

export function factorial(n: number): number {
  if (!Number.isInteger(n) || n < 0 || n > 170) throw new Error("Factorial requires an integer from 0 to 170.");
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

/** Safe expression evaluator for the scientific calculator (degrees for trig, like the original). */
export function calculateExpression(expression: string): number {
  let exp = expression.replace(/\s/g, "");
  if (!exp) throw new Error("Enter a calculation first.");
  if (!/^[0-9+\-*/().,!%^πeA-Za-z]+$/.test(exp)) throw new Error("Invalid characters in expression.");

  exp = exp
    .replace(/π/g, "Math.PI")
    .replace(/\be\b/g, "Math.E")
    .replace(/\^/g, "**")
    .replace(/\bsqrt\(/g, "Math.sqrt(")
    .replace(/\bsin\(/g, "Math.sin(Math.PI/180*")
    .replace(/\bcos\(/g, "Math.cos(Math.PI/180*")
    .replace(/\btan\(/g, "Math.tan(Math.PI/180*")
    .replace(/\blog\(/g, "Math.log10(")
    .replace(/\bln\(/g, "Math.log(");
  exp = exp.replace(/(\d+(?:\.\d+)?)!/g, (_, n) => `factorial(${n})`);

  // Only allow identifiers we generated ourselves.
  const identifiers = exp.match(/[A-Za-z_][A-Za-z0-9_.]*/g) || [];
  const allowed = new Set(["Math.PI", "Math.E", "Math.sqrt", "Math.sin", "Math.cos", "Math.tan", "Math.log10", "Math.log", "factorial"]);
  if (identifiers.some((id) => !allowed.has(id))) throw new Error("Invalid mathematical expression.");

  let result: unknown;
  try {
    // eslint-disable-next-line no-new-func
    result = Function("factorial", `"use strict"; return (${exp})`)(factorial);
  } catch (e) {
    if (e instanceof SyntaxError) throw new Error("Incomplete or invalid expression — check the brackets and operators.");
    throw e;
  }
  if (typeof result !== "number" || !Number.isFinite(result)) throw new Error("The result is not a finite number.");
  return result;
}

export function pearson(x: number[], y: number[]): number {
  if (x.length !== y.length || x.length < 2) throw new Error("Both variables must have the same number of values (at least 2).");
  const mx = mean(x), my = mean(y);
  const num = x.reduce((s, n, i) => s + (n - mx) * (y[i] - my), 0);
  const dx = Math.sqrt(x.reduce((s, n) => s + (n - mx) ** 2, 0));
  const dy = Math.sqrt(y.reduce((s, n) => s + (n - my) ** 2, 0));
  if (dx === 0 || dy === 0) throw new Error("Correlation cannot be calculated for a constant variable.");
  return num / (dx * dy);
}

export function counting(n: number, r: number, permutation: boolean): number {
  if (!Number.isInteger(n) || !Number.isInteger(r) || n < 0 || r < 0 || r > n || n > 170) {
    throw new Error("Use integers with 0 ≤ r ≤ n ≤ 170.");
  }
  return permutation ? factorial(n) / factorial(n - r) : factorial(n) / (factorial(r) * factorial(n - r));
}

export function parseMatrix(text: string): number[][] {
  const rows = text.trim().split(/\n+/).map((row) => row.split(/[\s,]+/).filter(Boolean).map(Number));
  if (!rows.length || rows.some((row) => !row.length || row.some((n) => !Number.isFinite(n)))) throw new Error("Enter a valid matrix.");
  if (rows.some((row) => row.length !== rows[0].length)) throw new Error("Every matrix row must have the same number of values.");
  return rows;
}

export function iqr(values: number[]) {
  const a = [...values].sort((x, y) => x - y);
  const q1 = median(a.slice(0, Math.floor(a.length / 2)));
  const q3 = median(a.slice(Math.ceil(a.length / 2)));
  const range = q3 - q1;
  const low = q1 - 1.5 * range, high = q3 + 1.5 * range;
  return { q1, q3, iqr: range, low, high, outliers: a.filter((n) => n < low || n > high) };
}

export function linearRegression(x: number[], y: number[]) {
  if (x.length !== y.length || x.length < 2) throw new Error("X and Y must have the same number of values.");
  const mx = mean(x), my = mean(y);
  const num = x.reduce((s, n, i) => s + (n - mx) * (y[i] - my), 0);
  const den = x.reduce((s, n) => s + (n - mx) ** 2, 0);
  if (!den) throw new Error("X values must not all be equal.");
  const slope = num / den;
  const intercept = my - slope * mx;
  const pred = x.map((n) => intercept + slope * n);
  const ssRes = y.reduce((s, n, i) => s + (n - pred[i]) ** 2, 0);
  const ssTot = y.reduce((s, n) => s + (n - my) ** 2, 0);
  return { slope, intercept, r2: ssTot === 0 ? 1 : 1 - ssRes / ssTot };
}
