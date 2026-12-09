"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";

export default function AuthForm({ mode }: { mode: "login" | "register" }) {
  const { user, login, register } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (user) router.replace("/dashboard");
  }, [user, router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      if (mode === "register") await register(email, password, displayName);
      else await login(email, password);
      router.replace("/dashboard");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const isLogin = mode === "login";
  return (
    <main className="auth-page">
      <div className="auth-wrap">
        <div className="auth-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/axiomiq-logo.png" alt="" />
          <div>
            <h1>AXIOMIQ</h1>
            <p>Mathematics, Statistics &amp; Data Science</p>
          </div>
        </div>
        <section className="auth-card">
          <span className="eyebrow">{isLogin ? "USER ACCOUNT" : "NEW ACCOUNT"}</span>
          <h2>{isLogin ? "Welcome back" : "Create your account"}</h2>
          <p className="sub">
            {isLogin
              ? "Sign in to access your AXIOMIQ workspace."
              : "Your datasets, documents, chats and research projects are saved securely on the server."}
          </p>
          <form onSubmit={submit}>
            {!isLogin && (
              <>
                <label htmlFor="displayName">Display name</label>
                <input id="displayName" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Your name" required />
              </>
            )}
            <label htmlFor="email">Email address</label>
            <input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
            <label htmlFor="password">Password</label>
            <input id="password" type="password" autoComplete={isLogin ? "current-password" : "new-password"} required minLength={8}
              value={password} onChange={(e) => setPassword(e.target.value)} placeholder={isLogin ? "Your password" : "At least 8 characters"} />
            <button type="submit" disabled={busy}>{busy ? "Please wait…" : isLogin ? "Sign In" : "Create Account"}</button>
          </form>
          <div className="auth-message" role="status">{message}</div>
          <div className="auth-links">
            {isLogin ? <Link href="/register">Create an account</Link> : <Link href="/login">I already have an account</Link>}
          </div>
          <div className="auth-notice">Secured with bcrypt password hashing and JWT sessions (FastAPI backend).</div>
        </section>
      </div>
    </main>
  );
}
