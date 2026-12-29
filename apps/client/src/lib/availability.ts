// Paket penugasan (fase 2): ketersediaan PIC + alihkan tiket aktif (fitur 10).
import { apiFetch } from "@/lib/api";
import type { PicCandidate } from "@/lib/ticket-assignment";

/** Alasan tidak tersedia — sama dengan server (UserUnavailability::REASONS). */
export const UNAVAILABLE_REASONS = ["Cuti", "Sakit", "Dinas luar", "Lainnya"] as const;

export type AvailabilityMember = PicCandidate & {
  unavailable_until: string | null;
  unavailable_reason: string | null;
  unavailable_note: string | null;
};

export type AvailabilityTeam = { id: number; name: string; members: AvailabilityMember[] };

export type MemberTicket = {
  id: number;
  ticket_number: string | null;
  subject: string;
  priority: string;
  created_at: string | null;
  organization: string | null;
};

export type ReassignMode = "auto" | "one";

export type ReassignPlanItem = {
  ticket_id: number;
  ticket_number: string | null;
  subject: string;
  priority: string;
  to_user_id: number;
  to_name: string;
  to_active_after: number;
};

export type ReassignInput = { ticketIds: number[]; mode: ReassignMode; toUserId?: number | null };

export async function getAvailability(): Promise<AvailabilityTeam[]> {
  const res = await apiFetch<{ data?: AvailabilityTeam[] }>("/portal/availability");
  return res?.data ?? [];
}

export async function markUnavailable(
  teamId: number,
  userId: number,
  input: { until: string; reason: string; note?: string | null }
) {
  const note = input.note?.trim() ? input.note.trim() : null;
  return apiFetch<{ message: string; data: AvailabilityMember | null }>(`/portal/availability/${userId}`, {
    method: "POST",
    body: JSON.stringify({ team_group_id: teamId, until: input.until, reason: input.reason, note }),
  });
}

export async function markAvailable(teamId: number, userId: number) {
  return apiFetch<{ message: string }>(`/portal/availability/${userId}?team_group_id=${teamId}`, { method: "DELETE" });
}

export async function getMemberTickets(teamId: number, userId: number): Promise<MemberTicket[]> {
  const res = await apiFetch<{ data?: MemberTicket[] }>(`/portal/teams/${teamId}/members/${userId}/tickets`);
  return res?.data ?? [];
}

function reassignBody(input: ReassignInput, dryRun: boolean) {
  return JSON.stringify({
    ticket_ids: input.ticketIds,
    mode: input.mode,
    to_user_id: input.mode === "one" ? input.toUserId ?? null : null,
    dry_run: dryRun,
  });
}

/** Perkiraan hasil pengalihan (tidak menyimpan apa pun). */
export async function previewReassign(teamId: number, userId: number, input: ReassignInput): Promise<ReassignPlanItem[]> {
  const res = await apiFetch<{ data?: ReassignPlanItem[] }>(`/portal/teams/${teamId}/members/${userId}/reassign`, {
    method: "POST",
    body: reassignBody(input, true),
  });
  return res?.data ?? [];
}

export async function saveReassign(teamId: number, userId: number, input: ReassignInput) {
  return apiFetch<{ message: string; data: ReassignPlanItem[] }>(`/portal/teams/${teamId}/members/${userId}/reassign`, {
    method: "POST",
    body: reassignBody(input, false),
  });
}

/** Tanggal hari ini (YYYY-MM-DD) menurut Asia/Jakarta, untuk batas input tanggal. */
export function todayJakarta(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(now);
}

/** Angka kartu Ketersediaan PIC. Anggota yang ada di dua divisi dihitung sekali. */
export function availabilityStats(teams: AvailabilityTeam[]) {
  const people = new Map<number, AvailabilityMember>();
  teams.forEach((t) => t.members.forEach((m) => people.set(m.user_id, m)));
  const all = [...people.values()];
  return {
    members: all.length,
    available: all.filter((m) => m.available).length,
    away: all.filter((m) => !m.available).length,
    active: all.reduce((sum, m) => sum + m.active_count, 0),
  };
}
