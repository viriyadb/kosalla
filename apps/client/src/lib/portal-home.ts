// Beranda portal (redesign "Lacak tiket", SPEC 2026-12-18 §6.2–6.3).
import { apiFetch } from "@/lib/api";
import type { TicketStage } from "@/lib/ticket-stage";
import type { RunningSla } from "@/lib/sla-label";

export type HomeTicketRow = {
  id: number;
  ticket_number: string | null;
  subject: string;
  stage: TicketStage;
  last_actor_name: string | null;
  last_actor_side: "viriya" | "customer" | null;
  last_activity_at: string;
};

export type CustomerHome = {
  first_name: string | null;
  running: HomeTicketRow[];
  running_count: number;
  done_this_month: number;
  avg_first_response_minutes: number | null;
  articles: { id: number; title: string; slug: string }[];
};

export const getCustomerHome = () => apiFetch<CustomerHome>("/portal/home/customer");

export type StaffHomeRow = HomeTicketRow & { organization: string | null; sla: RunningSla | null };

export type StaffHome = {
  first_name: string | null;
  urgent: StaffHomeRow[];
  waiting_count: number;
  late_count: number;
  open_count: number;
  closed_this_week: number;
  avg_first_response_minutes: number | null;
  target_minutes: number;
};

export const getStaffHome = () => apiFetch<StaffHome>("/portal/home/staff");

/** Sapaan menurut jam WIB (UTC+7). */
export function greetingFor(now: Date): string {
  const h = (now.getUTCHours() + 7) % 24;
  if (h < 11) return "Selamat pagi";
  if (h < 15) return "Selamat siang";
  if (h < 18) return "Selamat sore";
  return "Selamat malam";
}

/** "25 menit lalu", "2 jam lalu", "kemarin", "3 hari lalu". */
export function relativeAgo(iso: string, now: Date = new Date()): string {
  const min = Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 60000));
  if (min < 1) return "baru saja";
  if (min < 60) return `${min} menit lalu`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} jam lalu`;
  const d = Math.floor(h / 24);
  return d === 1 ? "kemarin" : `${d} hari lalu`;
}

/** Keterangan di bawah judul tiket: siapa terakhir bergerak. Tanpa istilah SLA. */
export function activityNote(row: HomeTicketRow, now: Date = new Date()): string {
  const ago = relativeAgo(row.last_activity_at, now);
  if (row.last_actor_side && row.last_actor_name) return `${row.last_actor_name} membalas ${ago}`;
  return row.stage === "diterima" ? `Dibuat ${ago}, menunggu engineer` : `Dibuat ${ago}`;
}

/** Menit kalender: 45 → "45 mnt", 90 → "1j 30m", ≥ 1 hari → "11 hari 22 jam" (menit dibuang), null → "–". */
export function formatMinutes(m: number | null): string {
  if (m === null || m === undefined) return "–";
  if (m < 60) return `${m} mnt`;
  if (m >= 24 * 60) {
    const hours = Math.floor((m % (24 * 60)) / 60);
    return `${Math.floor(m / (24 * 60))} hari${hours ? ` ${hours} jam` : ""}`;
  }
  return `${Math.floor(m / 60)}j ${String(m % 60).padStart(2, "0")}m`;
}
