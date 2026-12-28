import { fetchAllAsPage } from "@/lib/fetch-all-pages";
import { fetchOrExplain, httpErrorMessage } from "@/lib/http-error";
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "https://api.kosalla.viriyadb.com";

function getToken() {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("kosalla_token");
}

async function apiFetch(path: string, init: RequestInit = {}) {
  const token = getToken();
  if (!token) throw new Error("Unauthenticated");

  const res = await fetchOrExplain(`${API_URL}${path}`, {
    ...init,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
      Authorization: `Bearer ${token}`,
    },
    cache: "no-store",
  });

  const json = await res.json().catch(() => null);
  // status + errors (422 per kolom) ikut, supaya form bisa menaruh pesan di bawah kolomnya (revisi F2).
  if (!res.ok) {
    throw Object.assign(new Error(httpErrorMessage(res.status, json)), {
      status: res.status,
      errors: (json as { errors?: Record<string, string[]> } | null)?.errors,
    });
  }
  return json;
}

export type Contract = {
  id: number;
  organization_id: number;
  contract_number: string;
  start_date: string;
  end_date: string;
  status: "active" | "expired" | "terminated";
  reminder_days_before_end: number;
  notes?: string | null;
  organization?: { id: number; name: string };
};

/** Semua kontrak (server membaginya per 50 baris). */
export async function getContracts() {
  return fetchAllAsPage<Contract>("/api/admin/contracts", { fetcher: apiFetch });
}

export async function createContract(payload: {
  organization_id: number;
  contract_number: string;
  start_date: string;
  end_date: string;
  status?: "active" | "expired" | "terminated";
  reminder_days_before_end?: number;
  notes?: string | null;
}) {
  return apiFetch("/api/admin/contracts", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function deleteContract(id: number) {
  return apiFetch(`/api/admin/contracts/${id}`, { method: "DELETE" });
}

export async function updateContract(
  id: number,
  payload: Partial<{
    organization_id: number;
    contract_number: string;
    start_date: string;
    end_date: string;
    status: "active" | "expired" | "terminated";
    reminder_days_before_end: number;
    notes: string | null;
  }>
) {
  return apiFetch(`/api/admin/contracts/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

// ── Pengingat kontrak (fitur 20 fase 2) ──────────────────────────────────

export type FollowupStatus = "contacted" | "waiting_po" | "not_renewing" | "other";
export const FOLLOWUP_OPTIONS: Array<[FollowupStatus, string]> = [
  ["contacted", "Sudah dihubungi"],
  ["waiting_po", "Menunggu PO atau dokumen"],
  ["not_renewing", "Customer tidak memperpanjang"],
  ["other", "Lainnya"],
];

export type AttentionRow = {
  contract_id: number;
  contract_number: string;
  organization: { id: number; name: string | null };
  start_date: string | null;
  end_date: string;
  days_left: number;
  group: "expired" | "soon" | "reminder";
  reminder_days: number;
  followup_status: FollowupStatus | null;
  followup_label: string | null;
  followup_note: string | null;
  followup_at: string | null;
  followup_by: string | null;
};
export type AttentionCounts = { expired: number; soon: number; reminder: number; total: number };

export async function getContractAttention(): Promise<{ rows: AttentionRow[]; counts: AttentionCounts }> {
  const json = await apiFetch("/api/admin/contracts/attention");
  return { rows: json?.data ?? [], counts: json?.counts ?? { expired: 0, soon: 0, reminder: 0, total: 0 } };
}

export async function saveContractFollowup(id: number, status: FollowupStatus, note: string): Promise<void> {
  await apiFetch(`/api/admin/contracts/${id}/followup`, {
    method: "PUT",
    body: JSON.stringify({ status, note: note.trim() || null }),
  });
}

/** Kontrak perpanjangan mulai sehari setelah kontrak lama berakhir. */
export function renewStartDate(oldEnd: string): string {
  const d = new Date(`${oldEnd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
