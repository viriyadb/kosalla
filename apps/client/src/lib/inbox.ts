// Lonceng notifikasi (fitur 16 fase 2).
import { apiFetch } from "@/lib/api";

export type InboxItem = {
  id: string;
  kind: string | null;
  title: string;
  message: string;
  ticket_id: number | null;
  ticket_number: string | null;
  read_at: string | null;
  created_at: string | null;
};

export type InboxFilter = "all" | "unread";

/** Jumlah belum dibaca diambil ulang tiap 30 detik (bukan real-time). */
export const POLL_MS = 30_000;

export async function getInbox(filter: InboxFilter = "all"): Promise<{ items: InboxItem[]; unread: number }> {
  const res = await apiFetch<{ data?: InboxItem[]; unread?: number }>(filter === "unread" ? "/portal/inbox?filter=unread" : "/portal/inbox");
  return { items: res?.data ?? [], unread: res?.unread ?? 0 };
}

export async function getUnreadCount(): Promise<number> {
  const res = await apiFetch<{ unread?: number }>("/portal/inbox/count");
  return res?.unread ?? 0;
}

export async function markRead(id: string): Promise<number> {
  const res = await apiFetch<{ unread?: number }>(`/portal/inbox/${id}/read`, { method: "POST" });
  return res?.unread ?? 0;
}

/** Event jendela: hitungan lonceng berubah di luar komponen lonceng (revisi T14). */
export const INBOX_CHANGED = "kosalla:inbox-changed";

/** Lonceng tiket ini jadi terbaca (saat detail tiket dibuka), lalu lonceng diberi tahu. */
export async function markTicketRead(ticketId: number): Promise<number> {
  const res = await apiFetch<{ unread?: number }>(`/portal/inbox/ticket/${ticketId}/read`, { method: "POST" });
  if (typeof window !== "undefined") window.dispatchEvent(new Event(INBOX_CHANGED));
  return res?.unread ?? 0;
}

export async function markAllRead(): Promise<void> {
  await apiFetch("/portal/inbox/read-all", { method: "POST" });
}

const TZ = "Asia/Jakarta";
const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ });

/** "Baru saja", "5 menit lalu", "1 jam lalu", "Kemarin 08.30", "21 Nov" (WIB). */
export function whenLabel(iso: string | null, now: Date = new Date()): string {
  if (!iso) return "";
  const at = new Date(iso);
  const mins = Math.floor((now.getTime() - at.getTime()) / 60000);
  if (mins < 1) return "Baru saja";
  if (mins < 60) return `${mins} menit lalu`;
  if (dayKey(at) === dayKey(now)) return `${Math.floor(mins / 60)} jam lalu`;
  const yesterday = new Date(now.getTime() - 86_400_000);
  if (dayKey(at) === dayKey(yesterday)) {
    return `Kemarin ${at.toLocaleTimeString("id-ID", { timeZone: TZ, hour: "2-digit", minute: "2-digit" })}`;
  }
  return at.toLocaleDateString("id-ID", { timeZone: TZ, day: "numeric", month: "short" });
}
