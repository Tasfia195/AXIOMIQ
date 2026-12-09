"use client";

import { useEffect, useState } from "react";
import { HorizontalBars } from "@/components/charts";
import { PageIntro } from "@/components/ui";
import { api, fmtBytes, type User } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface Stats {
  users: number; activities: number; datasets: number; documents: number; vector_chunks: number; chat_messages: number;
  image_solves: number; projects: number; experiments: number; storage_bytes: number;
  top_tools: { tool: string; count: number }[];
  ai: { provider?: string; chat_model?: string; embedding_backend?: string; live: boolean; error?: string };
}
interface Activity { id: number; email: string; event_type: string; tool_name: string; description: string; created_at: string }

export default function Admin() {
  const { user } = useAuth();
  const [stats, setStats] = useState<Stats | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [error, setError] = useState("");

  const load = () => {
    Promise.all([api<Stats>("/admin/stats"), api<User[]>("/admin/users"), api<Activity[]>("/admin/activity?limit=40")])
      .then(([s, u, a]) => { setStats(s); setUsers(u); setActivity(a); })
      .catch((e) => setError(e.message));
  };
  useEffect(() => { if (user?.role === "admin") load(); }, [user]);

  const setRole = async (id: string, role: string) => {
    try { await api(`/admin/users/${id}/role`, { method: "PATCH", body: { role } }); load(); }
    catch (e) { setError((e as Error).message); }
  };

  if (user?.role !== "admin") return <div className="panel"><h3>Administrator access required.</h3></div>;

  return (
    <>
      <PageIntro eyebrow="ADMINISTRATION" title="Admin Panel" text="Platform usage, users and system status." />
      {error && <p className="error-text">{error}</p>}
      {stats && (
        <>
          <div className="stat-tiles">
            <div className="stat-tile"><span>USERS</span><strong>{stats.users}</strong></div>
            <div className="stat-tile"><span>DATASETS</span><strong>{stats.datasets}</strong><small>{fmtBytes(stats.storage_bytes)} in S3</small></div>
            <div className="stat-tile"><span>KNOWLEDGE DOCS</span><strong>{stats.documents}</strong><small>{stats.vector_chunks} vectors</small></div>
            <div className="stat-tile"><span>EXPERIMENTS</span><strong>{stats.experiments}</strong><small>{stats.projects} projects</small></div>
            <div className="stat-tile"><span>AI CHAT MESSAGES</span><strong>{stats.chat_messages}</strong></div>
            <div className="stat-tile"><span>IMAGE SOLVES</span><strong>{stats.image_solves}</strong></div>
            <div className="stat-tile"><span>ACTIVITY EVENTS</span><strong>{stats.activities}</strong></div>
            <div className="stat-tile"><span>AI ENGINE</span><strong style={{ fontSize: 15 }}>{stats.ai.live ? `${stats.ai.provider}` : "offline demo"}</strong><small>{stats.ai.embedding_backend || stats.ai.error}</small></div>
          </div>
          <div className="grid-2">
            <div className="panel"><h3>Most used tools</h3>
              <HorizontalBars labels={stats.top_tools.map((t) => t.tool)} values={stats.top_tools.map((t) => t.count)} label="Events" />
            </div>
            <div className="panel"><h3>Recent activity</h3>
              <div className="table-scroll"><table className="data-table"><tbody>
                {activity.map((a) => <tr key={a.id}><td>{a.email}</td><td>{a.tool_name}</td><td>{a.description || a.event_type}</td><td style={{ whiteSpace: "nowrap" }}>{new Date(a.created_at).toLocaleString()}</td></tr>)}
              </tbody></table></div>
            </div>
          </div>
        </>
      )}
      <div className="panel">
        <h3>Users ({users.length})</h3>
        <div className="table-scroll"><table className="data-table">
          <thead><tr><th>Email</th><th>Name</th><th>Plan</th><th>Joined</th><th>Role</th></tr></thead>
          <tbody>{users.map((u) => (
            <tr key={u.id}><td>{u.email}</td><td>{u.display_name}</td><td>{u.plan}</td><td>{new Date(u.created_at).toLocaleDateString()}</td>
              <td><select style={{ margin: 0, width: "auto" }} value={u.role} disabled={u.id === user.id} onChange={(e) => setRole(u.id, e.target.value)}>
                <option value="user">user</option><option value="admin">admin</option></select></td></tr>
          ))}</tbody>
        </table></div>
      </div>
    </>
  );
}
