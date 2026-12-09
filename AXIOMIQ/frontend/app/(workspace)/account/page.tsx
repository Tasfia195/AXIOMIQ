"use client";

import { useEffect, useState } from "react";
import { Output, PageIntro, useAction } from "@/components/ui";
import { api, type User } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export default function Account() {
  const { user, setUser } = useAuth();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState("");
  const [pw, setPw] = useState({ current: "", next: "" });
  const [pwMsg, setPwMsg] = useState("");
  const profile = useAction();
  const password = useAction();

  useEffect(() => {
    setName(user?.display_name || "");
    setEmail(user?.email || "");
  }, [user]);

  const save = () => profile.run(async () => {
    setUser(await api<User>("/me", { method: "PATCH", body: { display_name: name, email } }));
    setMsg("Profile saved.");
  });

  const changePw = () => password.run(async () => {
    await api("/me/password", { body: { current_password: pw.current, new_password: pw.next } });
    setPw({ current: "", next: "" });
    setPwMsg("Password changed.");
  });

  return (
    <>
      <PageIntro eyebrow="PERSONAL WORKSPACE" title="My Account" text="Your profile is stored in the AXIOMIQ PostgreSQL database." />
      <div className="panel account-panel">
        <h3>Account status</h3>
        <Output>Signed in as <strong>{user?.email}</strong> · Role: {user?.role} · Plan: {user?.plan} · Member since {user && new Date(user.created_at).toLocaleDateString()}</Output>
      </div>
      <div className="panel">
        <h3>Profile</h3>
        <label>Display Name</label><input value={name} onChange={(e) => setName(e.target.value)} />
        <label>Email</label><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <button className="btn btn-primary" onClick={save} disabled={profile.busy}>Save Profile</button>
        <Output error={profile.error}>{msg || "Update your name or email."}</Output>
      </div>
      <div className="panel">
        <h3>Change password</h3>
        <div className="two-columns">
          <div><label>Current password</label><input type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></div>
          <div><label>New password (min 8)</label><input type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></div>
        </div>
        <button className="btn btn-primary" onClick={changePw} disabled={password.busy}>Change Password</button>
        <Output error={password.error}>{pwMsg || "Passwords are hashed with bcrypt on the server."}</Output>
      </div>
    </>
  );
}
