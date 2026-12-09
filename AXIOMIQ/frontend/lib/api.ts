/* Typed client for the AXIOMIQ FastAPI backend. */

export const API_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");
const TOKEN_KEY = "axiomiq_token";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const tokenStore = {
  get: (): string | null => (typeof window === "undefined" ? null : localStorage.getItem(TOKEN_KEY)),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

function errorMessage(body: unknown, fallback: string): string {
  if (body && typeof body === "object" && "detail" in body) {
    const d = (body as { detail: unknown }).detail;
    if (typeof d === "string") return d;
    if (Array.isArray(d)) return d.map((e) => e?.msg ?? JSON.stringify(e)).join("; ");
  }
  return fallback;
}

export async function api<T = unknown>(
  path: string,
  options: { method?: string; body?: unknown; form?: FormData; raw?: boolean } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;
  let body: BodyInit | undefined;
  if (options.form) body = options.form;
  else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }

  let res: Response;
  try {
    res = await fetch(`${API_URL}/api${path}`, { method: options.method || (body ? "POST" : "GET"), headers, body });
  } catch {
    throw new ApiError(0, `Cannot reach the AXIOMIQ API at ${API_URL}. Is the backend running?`);
  }

  if (res.status === 401 && token) {
    tokenStore.clear();
    if (typeof window !== "undefined" && !location.pathname.startsWith("/login")) location.href = "/login";
  }
  if (!res.ok) {
    let parsed: unknown = null;
    try {
      parsed = await res.json();
    } catch {
      /* ignore */
    }
    throw new ApiError(res.status, errorMessage(parsed, `Request failed (${res.status}).`));
  }
  if (options.raw) return res as unknown as T;
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Fire-and-forget usage tracking (mirrors the old AXIOMIQ.logActivity). */
export function track(event_type: string, tool_name: string, description = "") {
  if (!tokenStore.get()) return;
  api("/me/activity", { body: { event_type, tool_name, description } }).catch(() => {});
}

/** Download a file returned either as a presigned S3 URL or as a direct response. */
export async function download(path: string, filename: string) {
  const res = await api<Response>(path, { raw: true });
  const type = res.headers.get("content-type") || "";
  if (type.includes("application/json")) {
    const { url } = (await res.json()) as { url: string };
    if (url) {
      window.location.href = url; // presigned S3 URL with Content-Disposition: attachment
      return;
    }
  }
  const blob = await res.blob();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ---------- shared types ---------- */
export interface User {
  id: string;
  email: string;
  display_name: string;
  role: "user" | "admin";
  plan: string;
  created_at: string;
}

export interface ColumnProfile {
  name: string;
  dtype: string;
  kind: "numeric" | "categorical" | "datetime" | "text" | "boolean";
  missing: number;
  missing_pct: number;
  unique: number;
  outliers?: number;
  stats?: Record<string, number | null>;
  top_values?: { value: string; count: number }[];
}

export interface Profile {
  n_rows: number;
  n_columns: number;
  quality: {
    score: number;
    missing_cells: number;
    missing_pct: number;
    duplicate_rows: number;
    outlier_values: number;
    completeness_pct: number;
  };
  columns: ColumnProfile[];
  correlation: { columns: string[]; matrix: (number | null)[][] } | null;
  warnings: string[];
  preview: { columns: string[]; rows: unknown[][] };
  cleaning_log?: string[];
}

export interface Dataset {
  id: string;
  parent_id: string | null;
  name: string;
  size_bytes: number;
  n_rows: number;
  n_columns: number;
  created_at: string;
  profile?: Profile;
}

export interface Experiment {
  id: string;
  project_id: string | null;
  dataset_id: string;
  target: string;
  task_type: string;
  model_name: string;
  test_size: number;
  created_at: string;
  results: {
    task: string;
    model_label: string;
    features: string[];
    n_train: number;
    n_test: number;
    metrics: Record<string, number>;
    confusion_matrix?: { labels: string[]; matrix: number[][] };
    feature_importance: { feature: string; importance: number; std: number }[];
    sample_predictions: { actual: unknown; predicted: unknown }[];
    training_seconds: number;
    warnings?: string[];
  };
}

export interface DocumentItem {
  id: string;
  title: string;
  content_type: string;
  size_bytes: number;
  n_chunks: number;
  n_characters: number;
  status: string;
  error: string;
  created_at: string;
}

export interface Source {
  document_id: string;
  title: string;
  chunk_index: number;
  score: number;
  excerpt: string;
}

export interface AIStatus {
  provider: string;
  chat_model?: string;
  vision_model?: string;
  embedding_backend?: string;
  embedding_dim?: number;
  live: boolean;
  error?: string;
}

export interface Project {
  id: string;
  topic: string;
  field: string;
  status: string;
  objectives: string;
  notes: string;
  dataset_id: string | null;
  report: string;
  created_at: string;
  updated_at: string;
}

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
