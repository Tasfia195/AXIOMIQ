"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AIStatusPill, useAIStatus } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const TOOLS = [
  { href: "/scientific", color: "purple", icon: "∑", tag: "MATH", title: "Scientific Calculator", text: "Advanced mathematical calculations." },
  { href: "/statistics", color: "blue", icon: "▥", tag: "ANALYSIS", title: "Statistics", text: "Mean, median, mode and more." },
  { href: "/metrics", color: "teal", icon: "◎", tag: "MACHINE LEARNING", title: "ML Metrics", text: "Evaluate classification models." },
  { href: "/dataset-lab", color: "pink", icon: "▤", tag: "DATA SCIENCE", title: "Dataset Analyzer", text: "Python-powered profiling, cleaning and validation." },
  { href: "/ai-assistant", color: "orange", icon: "✧", tag: "AI + RAG", title: "AI Assistant", text: "Ask questions grounded in your own notes." },
  { href: "/research-workspace", color: "green", icon: "⌬", tag: "ML TRAINING", title: "Research Workspace", text: "Train real scikit-learn models." },
];

interface Activity { id: number; event_type: string; tool_name: string; description: string; created_at: string }

export default function Dashboard() {
  const { user } = useAuth();
  const status = useAIStatus();
  const [activity, setActivity] = useState<Activity[]>([]);

  useEffect(() => {
    api<Activity[]>("/me/activity?limit=6").then(setActivity).catch(() => {});
  }, []);

  return (
    <>
      <div className="welcome-banner">
        <div className="welcome-content">
          <span className="eyebrow">WELCOME BACK, {(user?.display_name || "STUDENT").toUpperCase()}</span>
          <h2>Calculate smarter.<br /><span>Learn faster.</span></h2>
          <p>One workspace for calculations, statistics, machine learning, AI and data analysis.</p>
          <Link className="btn btn-primary" href="/scientific">Start Calculating <span>→</span></Link>
        </div>
        <div className="welcome-art">
          <div className="art-circle circle-one" />
          <div className="art-circle circle-two" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="art-symbol" src="/axiomiq-logo.png" alt="" style={{ top: 24, left: 48, width: 154, height: 154, background: "transparent", boxShadow: "none", borderRadius: 0, transform: "none", objectFit: "contain", display: "block" }} />
          <span className="floating-symbol symbol-a">π</span>
          <span className="floating-symbol symbol-b">√x</span>
          <span className="floating-symbol symbol-c">Σ</span>
          <span className="calc-equation-chip top">f(x) = x² + 3x + 2</span>
          <span className="calc-equation-chip bottom">Σ (xᵢ − μ)² / n</span>
        </div>
      </div>

      <div className="section-heading">
        <div><span className="eyebrow">QUICK ACCESS</span><h2>Explore your tools</h2></div>
        <AIStatusPill status={status} />
      </div>

      <div className="tool-grid">
        {TOOLS.map((t) => (
          <Link key={t.href} href={t.href} className={`tool-card ${t.color}`} style={{ textDecoration: "none" }}>
            <span className="tool-icon">{t.icon}</span><span className="tool-tag">{t.tag}</span>
            <h3>{t.title}</h3><p>{t.text}</p><span className="card-arrow">↗</span>
          </Link>
        ))}
      </div>

      <div className="dashboard-bottom">
        <div className="panel">
          <span className="eyebrow">RECENT ACTIVITY</span>
          <h3>Your latest work</h3>
          {activity.length ? (
            <table className="data-table">
              <tbody>
                {activity.map((a) => (
                  <tr key={a.id}>
                    <td>{a.tool_name}</td>
                    <td>{a.description || a.event_type}</td>
                    <td style={{ whiteSpace: "nowrap", color: "var(--muted)" }}>{new Date(a.created_at).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p>Practice mathematics, explore datasets and understand machine learning concepts in one place.</p>
          )}
          <Link className="btn btn-outline" href="/advanced-lab">Explore Research Labs →</Link>
        </div>
        <div className="mini-promo">
          <span>✦ {user?.plan?.toUpperCase()} PLAN</span>
          <h3>Take your analysis further.</h3>
          <p>Upload notes to your Knowledge Base and let the AI answer from them.</p>
          <Link className="btn btn-light btn-small" href="/knowledge-base">Open Knowledge Base</Link>
        </div>
      </div>
    </>
  );
}
