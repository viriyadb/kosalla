// Asisten AI di portal customer (G4 fitur 23) + halaman staf "Percakapan Asisten".
import { apiFetch } from "@/lib/api";
import { takeOrFetch, ticketPaths } from "@/lib/ticket-preload";

export type AssistantSource = { type: "kb" | "document" | "panduan"; title: string; page: number | null };

export type MessageRow = {
  id: number;
  role: "user" | "assistant";
  content: string;
  sources: AssistantSource[];
  unanswered: boolean;
  blocked: boolean;
  /** Balasan tetap: pertanyaan tentang produk yang bukan milik organisasi penanya. */
  other_product?: boolean;
  feedback: "terjawab" | "belum" | null;
  created_at: string | null;
};

export type Outcome = "terjawab" | "belum_terjawab" | "luar_lingkup" | "produk_lain" | "jadi_tiket" | null;

export type ConvRow = {
  id: number;
  outcome: Outcome;
  ticket_id: number | null;
  offer_ticket: boolean;
  messages: MessageRow[];
};

export type TicketDraft = { subject: string; description: string; inventory_item_id: number | null };

export type AiCapabilities = { assistant: boolean; draft: boolean; summary: boolean; topics: boolean };

export type StaffConvRow = {
  id: number;
  organization: string | null;
  user: string | null;
  first_question: string | null;
  outcome: Outcome;
  ticket_id: number | null;
  ticket_number: string | null;
  updated_at: string | null;
};

export type StaffConvDetail = ConvRow & { organization: string | null; user: string | null; ticket_number: string | null };

const P = "/portal/assistant";

/**
 * Fitur AI yang boleh dipakai user. Dicoba ulang (maks 3×) bila server sedang lambat atau
 * tersendat, supaya tombol AI tidak hilang hanya karena satu permintaan gagal.
 * Galat 4xx (mis. 401/403) tidak dicoba ulang.
 */
export async function getAiCapabilities(): Promise<AiCapabilities> {
  let last: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await apiFetch<AiCapabilities>("/ai/capabilities");
    } catch (e) {
      last = e;
      const status = (e as { status?: number }).status;
      if (status && status >= 400 && status < 500) throw e;
      if (attempt < 2) await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    }
  }
  throw last;
}

export const startConversation = () => apiFetch<ConvRow>(`${P}/conversations`, { method: "POST" });

/** Contoh pertanyaan saat chat kosong (judul artikel KB produk organisasi). Gagal = tanpa contoh. */
export async function getSuggestions(): Promise<string[]> {
  try {
    const res = await apiFetch<{ data?: string[] }>(`${P}/suggestions`);
    return res?.data ?? [];
  } catch {
    return [];
  }
}

export const getConversation = (id: number) => apiFetch<ConvRow>(`${P}/conversations/${id}`);

export const sendMessage = (id: number, text: string) =>
  apiFetch<ConvRow>(`${P}/conversations/${id}/messages`, { method: "POST", body: JSON.stringify({ text }) });

export const sendFeedback = (messageId: number, answered: boolean) =>
  apiFetch<ConvRow>(`${P}/messages/${messageId}/feedback`, { method: "POST", body: JSON.stringify({ answered }) });

export const resolveConversation = (id: number) => apiFetch<ConvRow>(`${P}/conversations/${id}/resolve`, { method: "POST" });

export const getTicketDraft = (id: number) => apiFetch<TicketDraft>(`${P}/conversations/${id}/ticket-draft`, { method: "POST" });

export const listStaffConversations = (opts: { unanswered?: boolean; page?: number; days?: number | null } = {}) => {
  const q = new URLSearchParams();
  if (opts.unanswered) q.set("belum_terjawab", "1");
  if (opts.days) q.set("days", String(opts.days));
  if (opts.page && opts.page > 1) q.set("page", String(opts.page));
  const qs = q.toString();
  return apiFetch<{ data: StaffConvRow[]; meta: { current_page: number; last_page: number; total: number } }>(
    `/assistant-conversations${qs ? `?${qs}` : ""}`
  );
};

export const getStaffConversation = (id: number) => apiFetch<StaffConvDetail>(`/assistant-conversations/${id}`);

export const getTicketAssistantConversation = (ticketId: number) =>
  takeOrFetch<{ conversation: { id: number; created_at: string | null; messages: MessageRow[] } | null }>(
    ticketPaths.conversation(ticketId)
  );

export const OUTCOME_LABEL: Record<Exclude<Outcome, null>, string> = {
  terjawab: "Terjawab",
  belum_terjawab: "Belum terjawab",
  luar_lingkup: "Di luar lingkup",
  produk_lain: "Produk lain",
  jadi_tiket: "Jadi tiket",
};

export function outcomeLabel(row: { outcome: Outcome; ticket_number?: string | null; ticket_id?: number | null }): string {
  if (row.outcome === null) return "Berjalan";
  if (row.outcome === "jadi_tiket") return `Jadi tiket ${row.ticket_number ?? (row.ticket_id ? `#${row.ticket_id}` : "")}`.trim();
  return OUTCOME_LABEL[row.outcome];
}

/** "10.43" (WIB) */
export const chatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });

/** "Sumber: A · b.pdf hlm. 3" */
/** `max` menyingkat daftar panjang ("… · dan 3 lainnya"); tanpa `max` semua sumber ditulis. */
export function sourcesText(sources: AssistantSource[], max?: number): string {
  const shown = max && sources.length > max ? sources.slice(0, max) : sources;
  const text = shown.map((s) => (s.page ? `${s.title} hlm. ${s.page}` : s.title)).join(" · ");
  return shown.length < sources.length ? `${text} · dan ${sources.length - shown.length} lainnya` : text;
}
