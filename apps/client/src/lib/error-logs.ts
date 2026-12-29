// Admin → Log Error: error server + database (30 hari), dicari per kode, diunduh .txt.
import { API_BASE, apiFetch, downloadWithAuth } from "@/lib/api";

export type ErrorKind = "server" | "database";
export type ErrorRange = 1 | 7 | 30;

export type ErrorLogRow = {
  id: number;
  ref: string;
  kind: ErrorKind;
  class: string;
  message: string;
  location: string;
  page: string;
  user: string | null;
  fields: string[];
  created_at: string;
};
export type ErrorLogDetail = ErrorLogRow & { trace: string };

export type ErrorLogList = {
  data: ErrorLogRow[];
  meta: { total: number; current_page: number; last_page: number };
  stats: { today: number; week: number; top_file: { file: string; count: number } | null; retention_days: number };
  downloads: Array<{ user: string; file: string; at: string }>;
};

export type ErrorLogFilter = { days: ErrorRange; q?: string; kind?: ErrorKind | ""; page?: number };

export const KIND_LABEL: Record<ErrorKind, string> = { server: "Error server", database: "Error database" };

export function errorLogQuery(f: ErrorLogFilter): string {
  const p = new URLSearchParams({ days: String(f.days) });
  if (f.q?.trim()) p.set("q", f.q.trim());
  if (f.kind) p.set("kind", f.kind);
  if (f.page && f.page > 1) p.set("page", String(f.page));
  return p.toString();
}

export function listErrorLogs(f: ErrorLogFilter): Promise<ErrorLogList> {
  return apiFetch<ErrorLogList>(`/admin/error-logs?${errorLogQuery(f)}`);
}

export async function getErrorLog(id: number): Promise<ErrorLogDetail> {
  return (await apiFetch<{ data: ErrorLogDetail }>(`/admin/error-logs/${id}`)).data;
}

/** Unduh hasil filter sebagai .txt (nama file dari server). */
export function downloadErrorLogs(f: ErrorLogFilter): Promise<void> {
  return downloadWithAuth(`${API_BASE}/admin/error-logs/download?${errorLogQuery({ ...f, page: undefined })}`);
}

export function downloadErrorLog(id: number): Promise<void> {
  return downloadWithAuth(`${API_BASE}/admin/error-logs/download?id=${id}`);
}

/** Log mentah satu tanggal (YYYY-MM-DD). */
export function downloadRawLog(date: string): Promise<void> {
  return downloadWithAuth(`${API_BASE}/admin/error-logs/raw?date=${encodeURIComponent(date)}`);
}
