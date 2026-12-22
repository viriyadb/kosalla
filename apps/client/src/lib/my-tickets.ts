// Paket penugasan (fase 2): Tiket Saya (fitur 13).
import { apiFetch } from "@/lib/api";
import type { RunningSla } from "@/lib/sla-label";

export type MyTicket = {
  id: number;
  ticket_number: string | null;
  subject: string;
  priority: string;
  status: string;
  organization: string | null;
  waiting_since: string | null;
  last_public_from: "customer" | "viriya" | null;
  /** Tiket Internal staf Viriya ke tim tujuan (RND). */
  is_internal?: boolean;
  /** Giliran SLA berjalan (redesign §6.7); null = tiket internal / tanpa giliran. */
  sla?: RunningSla | null;
  /** Hanya di daftar "Disebut di tiket" (fitur 14): penyebut terbaru. */
  mentioned_by?: string | null;
  mentioned_at?: string | null;
};

/** Revisi B6: antrean Distribusi Tiket milik PM (null = user bukan PM). */
export type AwaitingDistribution = {
  count: number;
  oldest: { id: number; ticket_number: string | null; subject: string; priority: string; waiting_since: string | null } | null;
};

export type MyTicketLists = { held: MyTicket[]; mentioned: MyTicket[]; awaitingDistribution?: AwaitingDistribution | null };

/** Sudah diurut server: prioritas tertinggi, lalu paling lama menunggu. */
export async function getMyTickets(): Promise<MyTicketLists> {
  const res = await apiFetch<{ data?: MyTicket[]; mentioned?: MyTicket[]; awaiting_distribution?: AwaitingDistribution | null }>("/portal/my-tickets");
  return { held: res?.data ?? [], mentioned: res?.mentioned ?? [], awaitingDistribution: res?.awaiting_distribution ?? null };
}

/** "35 menit", "5 jam", "3 hari" sejak $iso sampai $now. */
export function waitingLabel(iso: string | null, now: Date = new Date()): string {
  if (!iso) return "–";
  const mins = Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins} menit`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} jam`;
  return `${Math.floor(hours / 24)} hari`;
}

export function lastSenderLabel(from: MyTicket["last_public_from"]): string {
  if (from === "customer") return "Customer";
  if (from === "viriya") return "Viriya";
  return "Belum ada balasan";
}

/** Angka ringkas Tiket Saya: dipegang, prioritas tinggi, lewat SLA, menunggu lebih dari sehari, disebut. */
export function myTicketStats(lists: MyTicketLists, now: Date = new Date()) {
  const dayAgo = now.getTime() - 24 * 60 * 60 * 1000;
  return {
    held: lists.held.length,
    high: lists.held.filter((t) => t.priority === "high").length,
    late: lists.held.filter((t) => t.sla?.side === "viriya" && t.sla.late).length,
    // Revisi B14: hanya giliran Viriya (customer terakhir membalas / belum ada balasan).
    waitingOverDay: lists.held.filter(
      (t) => t.last_public_from !== "viriya" && t.waiting_since !== null && new Date(t.waiting_since).getTime() <= dayAgo
    ).length,
    mentioned: lists.mentioned.length,
  };
}
