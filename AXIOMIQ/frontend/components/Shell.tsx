"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { NAV_GROUPS, titleFor } from "@/lib/nav";

/** Sidebar + top bar wrapper for every signed-in page (replaces the old single index.html). */
export default function Shell({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  useEffect(() => setOpen(false), [pathname]);

  if (loading || !user) return <div className="loading-screen">Loading AXIOMIQ…</div>;

  const title = titleFor(pathname);

  return (
    <div className="app">
      <aside className={`sidebar ${open ? "sidebar-open" : ""}`} id="sidebar">
        <div className="brand">
          <div className="brand-logo" style={{ width: 54, height: 54, flex: "0 0 54px", background: "transparent", borderRadius: 0, overflow: "visible" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/axiomiq-logo.png" alt="" style={{ width: 64, height: 64, maxWidth: "none", objectFit: "contain" }} />
          </div>
          <div>
            <h2>AXIOMIQ</h2>
            <span>Mathematics, Statistics &amp; Data Science</span>
          </div>
        </div>

        {NAV_GROUPS.filter((g) => !g.adminOnly || user.role === "admin").map((group) => (
          <div key={group.label}>
            <div className="nav-label">{group.label}</div>
            <nav className="navigation">
              {group.items.map((item) => (
                <Link key={item.href} href={item.href} className={`nav-link ${pathname.startsWith(item.href) ? "active" : ""}`}>
                  <span>{item.icon}</span> {item.label}
                  {item.badge === "PRO" && <small>PRO</small>}
                  {item.badge === "NEW" && <em className="new-tag">NEW</em>}
                </Link>
              ))}
            </nav>
          </div>
        ))}

        <div className="sidebar-bottom">
          <div className="upgrade-card">
            <div className="upgrade-icon">✦</div>
            <h3>{user.plan === "Free" ? "Unlock Pro Tools" : user.plan}</h3>
            <p>Explore advanced Data Science features.</p>
            <Link className="btn btn-light btn-small" href="/plans">Explore Plans</Link>
          </div>
          <p className="sidebar-footer">© 2026 AXIOMIQ</p>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="topbar-left">
            <button className="menu-btn" aria-label="Toggle menu" onClick={() => setOpen((o) => !o)}>☰</button>
            <div>
              <div className="breadcrumb">Workspace / <span>{title}</span></div>
              <h1>{title}</h1>
            </div>
          </div>
          <div className="topbar-right">
            <Link className="btn btn-outline btn-small" href="/account" style={{ textDecoration: "none" }}>
              {user.display_name || "My Account"}
            </Link>
            <button className="btn btn-primary btn-small" onClick={() => { logout(); router.replace("/login"); }}>
              Sign out
            </button>
          </div>
        </header>
        <div className="content">
          <section className="page active">{children}</section>
        </div>
      </main>
    </div>
  );
}
