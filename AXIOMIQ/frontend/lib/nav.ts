export interface NavItem {
  href: string;
  icon: string;
  label: string;
  title?: string; // heading shown in the top bar if different from label
  badge?: "PRO" | "NEW";
}

export const NAV_GROUPS: { label: string; items: NavItem[]; adminOnly?: boolean }[] = [
  {
    label: "01 / WORKSPACE",
    items: [
      { href: "/dashboard", icon: "⌂", label: "Dashboard" },
      { href: "/scientific", icon: "∑", label: "Scientific Calculator" },
      { href: "/statistics", icon: "▥", label: "Statistics" },
      { href: "/probability", icon: "◉", label: "Probability" },
      { href: "/metrics", icon: "◎", label: "ML Metrics" },
      { href: "/matrix", icon: "▦", label: "Linear Algebra" },
      { href: "/data", icon: "⌁", label: "Data Science Tools" },
    ],
  },
  {
    label: "02 / AI & ADVANCED",
    items: [
      { href: "/ai-solver", icon: "✦", label: "AI Image Solver", badge: "PRO" },
      { href: "/ai-assistant", icon: "✧", label: "AI Assistant", title: "AI Data Science Assistant", badge: "PRO" },
      { href: "/knowledge-base", icon: "❖", label: "Knowledge Base", badge: "NEW" },
      { href: "/dataset-lab", icon: "▤", label: "Dataset Analyzer" },
      { href: "/advanced-lab", icon: "⌘", label: "Research Labs" },
    ],
  },
  {
    label: "03 / THESIS & PROJECT",
    items: [{ href: "/research-workspace", icon: "⌬", label: "Research Workspace" }],
  },
  {
    label: "04 / ACCOUNT",
    items: [
      { href: "/plans", icon: "♛", label: "Membership" },
      { href: "/account", icon: "♙", label: "My Account" },
    ],
  },
  {
    label: "05 / ADMIN",
    adminOnly: true,
    items: [{ href: "/admin", icon: "⚙", label: "Admin Panel" }],
  },
];

export function titleFor(pathname: string): string {
  for (const g of NAV_GROUPS) for (const i of g.items) if (pathname.startsWith(i.href)) return i.title || i.label;
  return "Dashboard";
}
