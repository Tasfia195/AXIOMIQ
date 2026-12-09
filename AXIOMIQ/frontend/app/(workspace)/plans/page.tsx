"use client";

import { useState } from "react";
import { Output, PageIntro } from "@/components/ui";
import { api, type User } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const PLANS = [
  { name: "Free", label: "STARTER", price: "৳0", text: "For everyday learning and calculations.",
    items: ["Scientific Calculator", "Statistics & Probability", "ML Metrics", "Basic Data Tools"] },
  { name: "Pro Student", label: "STUDENT PRO", price: "৳199", text: "For students who want more advanced tools.", featured: true,
    items: ["Everything in Free", "Python Dataset Analyzer", "AI Assistant with Knowledge Base", "AI Image Solver"] },
  { name: "Pro Researcher", label: "RESEARCH", price: "৳399", text: "For advanced learning and research workflows.",
    items: ["Everything in Student Pro", "Research Workspace + ML training", "AI-drafted research reports", "Larger uploads"] },
] as const;

export default function Plans() {
  const { user, setUser } = useAuth();
  const [msg, setMsg] = useState<React.ReactNode>("Membership is a demo: choosing a plan updates your account, but no payment is taken.");

  const choose = async (plan: string) => {
    try {
      setUser(await api<User>("/me/plan", { body: { plan } }));
      setMsg(<><h4>{plan} selected</h4><p>Saved to your account. This is a demonstration only — no payment has been taken.</p></>);
    } catch (e) { setMsg(<span className="error-text">{(e as Error).message}</span>); }
  };

  return (
    <>
      <PageIntro eyebrow="MEMBERSHIP" title="Choose your experience" text="Start free and explore additional features as the platform grows." />
      <div className="plans-grid">
        {PLANS.map((p) => (
          <div key={p.name} className={`plan-card ${"featured" in p ? "featured-plan" : ""}`}>
            <span className="plan-label">{p.label}</span><h3>{p.name}</h3>
            <div className="price">{p.price} <small>/ month</small></div>
            <p>{p.text}</p>
            <ul>{p.items.map((i) => <li key={i}>{i}</li>)}</ul>
            <button className={`btn ${user?.plan === p.name ? "btn-outline" : "btn-primary"} plan-button`} disabled={user?.plan === p.name} onClick={() => choose(p.name)}>
              {user?.plan === p.name ? "Current Plan" : `Choose ${p.name}`}
            </button>
          </div>
        ))}
      </div>
      <Output>{msg}</Output>
    </>
  );
}
