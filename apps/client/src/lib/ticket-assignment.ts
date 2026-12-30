// Paket penugasan (fase 2): riwayat tiket (fitur 11) + PIC otomatis (fitur 9).
import { apiFetch } from "@/lib/api";
import { takeOrFetch, ticketPaths } from "@/lib/ticket-preload";

export type AssignmentState = "auto" | "manual" | "waiting" | "pm" | "none";

/** Satu baris riwayat. Judul & detail sudah dirender server (bahasa Indonesia). */
export type TicketHistoryItem = {
  id: number;
  type: string;
  at: string | null;
  title: string;
  detail: string | null;
  actor: { id: number; name: string } | null;
};

export type PicCandidate = {
  user_id: number;
  name: string;
  role?: string;
  is_lead: boolean;
  active_count: number;
  last_assigned_at: string | null;
  available: boolean;
  status: string;
  result?: string;
  is_current?: boolean;
};

/** Ringkasan penugasan di detail tiket (staf saja; customer = null). */
export type TicketAssignment = {
  state: AssignmentState;
  team: { id: number; name: string } | null;
  pic: { id: number; name: string } | null;
  at: string | null;
  reason: string | null;
  by: { id: number; name: string } | null;
  candidates: PicCandidate[] | null;
};

export type PicChangeInput = {
  user_id: number | null;
  reason: string;
  note: string;
};

/** Alasan ganti PIC — sama dengan server (TicketAssignmentService::CHANGE_REASONS). */
export const PIC_CHANGE_REASONS = [
  "Butuh keahlian khusus",
  "Beban kerja",
  "Cuti",
  "Sakit",
  "Dinas luar",
  "Lainnya",
] as const;

export async function getTicketHistory(ticketId: number | string): Promise<TicketHistoryItem[]> {
  const res = await takeOrFetch<{ data?: TicketHistoryItem[] }>(ticketPaths.history(ticketId));
  return res?.data ?? [];
}

export async function getPicCandidates(ticketId: number | string): Promise<PicCandidate[]> {
  const res = await apiFetch<{ data?: PicCandidate[] }>(`/portal/tickets/${ticketId}/pic-candidates`);
  return res?.data ?? [];
}

export async function changeTicketPic(
  ticketId: number | string,
  input: { user_id: number; reason: string; note?: string | null }
) {
  const note = input.note?.trim() ? input.note.trim() : null;
  return apiFetch<{ message: string; data: unknown }>(`/portal/tickets/${ticketId}/pic`, {
    method: "PATCH",
    body: JSON.stringify({ user_id: input.user_id, reason: input.reason, note }),
  });
}

export function assignmentStateLabel(state: AssignmentState): string {
  switch (state) {
    case "auto":
      return "Otomatis";
    case "manual":
      return "Diganti Team Lead";
    case "waiting":
      return "Menunggu PIC";
    case "pm":
      return "Menunggu PM";
    default:
      return "Belum tercatat";
  }
}

/** Pesan galat pertama (atau null bila valid) — aturan sama dengan server. */
export function validatePicChange(input: PicChangeInput): string | null {
  if (!input.user_id) return "PIC baru wajib dipilih.";
  if (!input.reason) return "Alasan wajib dipilih.";
  if (input.reason === "Lainnya" && !input.note.trim()) {
    return "Catatan wajib diisi kalau alasannya Lainnya.";
  }
  return null;
}
