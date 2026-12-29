import { fetchAllAsPage } from "@/lib/fetch-all-pages";
import { fetchOrExplain, httpErrorMessage } from "@/lib/http-error";
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "https://api.kosalla.viriyadb.com";

function getToken() {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("kosalla_token");
}

async function apiFetch(path: string, init: RequestInit = {}) {
  const token = getToken();
  const headers: Record<string, string> = { Accept: "application/json" };
  if (init.body) headers["Content-Type"] = "application/json";
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetchOrExplain(`${API_URL}${path}`, {
    ...init,
    headers: { ...headers, ...(init.headers as any) },
    cache: "no-store",
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(httpErrorMessage(res.status, data));
  return data;
}

export type AdminUser = {
  id: number;
  name: string;
  email: string;
  organization_id: number | null;
  location_id: number | null;
  master_role_id: number | null;
  is_ceo?: boolean;
  /** Nonaktifkan akun (fitur 17). */
  is_active?: boolean;
  deactivated_at?: string | null;
  deactivation_reason?: string | null;
  organization?: any;
  location?: any;
  master_role?: any;
  masterRole?: any;
};

export async function getUsers(params?: { search?: string; role?: string }) {
  const qs = new URLSearchParams();
  if (params?.search) qs.set("search", params.search);
  if (params?.role) qs.set("role", params.role);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return fetchAllAsPage<AdminUser>(`/api/admin/users${suffix}`, { fetcher: apiFetch });
}

export async function createUser(payload: {
  name: string;
  email: string;
  password: string;
  organization_id: number;
  location_id?: number | null;
  master_role_id: number;
  /** Role CEO (fitur 15), hanya berlaku untuk viriyastaff. */
  is_ceo?: boolean;
}) {
  return apiFetch("/api/admin/users", { method: "POST", body: JSON.stringify(payload) });
}

export async function updateUser(id: number, payload: any) {
  return apiFetch(`/api/admin/users/${id}`, { method: "PUT", body: JSON.stringify(payload) });
}

export async function deleteUser(id: number) {
  return apiFetch(`/api/admin/users/${id}`, { method: "DELETE" });
}

/** Nonaktifkan akun (fitur 17): alasan wajib. */
/** Revisi B7: untuk customer yang masih punya tiket terbuka. */
export type ReporterAction = { ticket_action: "move"; new_reporter_id: number } | { ticket_action: "close" };

export async function deactivateUser(id: number, reason: string, action?: ReporterAction): Promise<AdminUser> {
  const res = await apiFetch(`/api/admin/users/${id}/deactivate`, { method: "POST", body: JSON.stringify({ reason, ...action }) });
  return res.data as AdminUser;
}

export type OpenTickets = { count: number; colleagues: { id: number; name: string; email: string | null }[] };

/** Tiket terbuka yang dilaporkan akun ini + rekan satu organisasi (revisi B7). */
export async function getOpenTickets(id: number): Promise<OpenTickets> {
  const res = await apiFetch(`/api/admin/users/${id}/open-tickets`);
  return (res?.data ?? { count: 0, colleagues: [] }) as OpenTickets;
}

export async function activateUser(id: number): Promise<AdminUser> {
  const res = await apiFetch(`/api/admin/users/${id}/activate`, { method: "POST" });
  return res.data as AdminUser;
}

export async function getMasterRoles() {
  return apiFetch("/api/admin/master-roles");
}
