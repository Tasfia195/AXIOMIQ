"use client";

import { useRef, useState } from "react";
import { PageIntro } from "@/components/ui";
import { calculateExpression, format } from "@/lib/math";

const KEYS: [string, string, string?][] = [
  ["sin", "sin(", "function"], ["cos", "cos(", "function"], ["tan", "tan(", "function"], ["√", "sqrt(", "function"], ["AC", "__clear", "danger"],
  ["log", "log(", "function"], ["ln", "ln(", "function"], ["π", "π", "function"], ["xʸ", "^", "function"], ["DEL", "__del", "danger"],
  ["7", "7"], ["8", "8"], ["9", "9"], ["÷", "/", "operator"], ["(", "(", "operator"],
  ["4", "4"], ["5", "5"], ["6", "6"], ["×", "*", "operator"], [")", ")", "operator"],
  ["1", "1"], ["2", "2"], ["3", "3"], ["−", "-", "operator"], ["n!", "!", "function"],
  ["0", "0"], [".", "."], ["e", "e"], ["+", "+", "operator"], ["=", "__eq", "equals"],
];

export default function Scientific() {
  const input = useRef<HTMLInputElement>(null);
  const [expr, setExpr] = useState("");
  const [result, setResult] = useState("0");
  const [history, setHistory] = useState<string[]>([]);

  const setCaret = (pos: number) => requestAnimationFrame(() => { input.current?.focus(); input.current?.setSelectionRange(pos, pos); });

  const press = (value: string) => {
    const el = input.current;
    const start = el?.selectionStart ?? expr.length;
    const end = el?.selectionEnd ?? expr.length;
    if (value === "__clear") { setExpr(""); setResult("0"); return; }
    if (value === "__eq") return run();
    if (value === "__del") {
      if (start !== end) { setExpr(expr.slice(0, start) + expr.slice(end)); setCaret(start); }
      else if (start > 0) { setExpr(expr.slice(0, start - 1) + expr.slice(start)); setCaret(start - 1); }
      return;
    }
    setExpr(expr.slice(0, start) + value + expr.slice(end));
    setCaret(start + value.length);
  };

  const run = () => {
    try {
      const r = format(calculateExpression(expr));
      setResult(r);
      setHistory((h) => [`${expr} = ${r}`, ...h].slice(0, 5));
    } catch (e) {
      setResult((e as Error).message);
    }
  };

  return (
    <>
      <PageIntro eyebrow="MATHEMATICS" title="Scientific Calculator" text="Perform basic and advanced mathematical calculations. Trigonometry uses degrees." />
      <div className="calculator panel">
        <div className="calc-screen">
          <div className="calc-label">EXPRESSION</div>
          <input ref={input} value={expr} onChange={(e) => setExpr(e.target.value)} onKeyDown={(e) => e.key === "Enter" && run()} placeholder="Enter a calculation..." autoComplete="off" />
          <div className="calc-label">RESULT</div>
          <div className="calc-result">{result}</div>
        </div>
        <div className="keypad">
          {KEYS.map(([label, value, kind]) => (
            <button key={label} className={`key ${kind || ""}`} onClick={() => press(value)}>{label}</button>
          ))}
        </div>
        <div className="history">
          <h4>Recent calculations</h4>
          {history.length ? history.map((h, i) => <p key={i}>{h}</p>) : <p>No calculations yet.</p>}
        </div>
      </div>
    </>
  );
}
