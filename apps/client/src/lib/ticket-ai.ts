// AI untuk staf di detail tiket (G4 fitur 24 draf balasan, 26 ringkasan).
import { apiFetch } from "@/lib/api";
import { takeOrFetch, ticketPaths } from "@/lib/ticket-preload";
import type { AssistantSource } from "@/lib/assistant";

export type SummaryRow = {
  masalah: string;
  sudah_dicoba: string;
  posisi: string;
  created_at: string | null;
  created_by: string | null;
  stale: boolean;
  /** Kenapa usang: tiket ditutup setelah ringkasan dibuat, atau ada pesan baru. */
  stale_reason?: "ticket_closed" | "new_messages" | null;
};

export type TicketAiFlags = { draft: boolean; summary: boolean; latest_summary: SummaryRow | null };

export type TicketDraftResult = { content: string; sources: AssistantSource[] };

export const getTicketAi = (ticketId: number) => takeOrFetch<TicketAiFlags>(ticketPaths.ai(ticketId));

export const createTicketDraft = (ticketId: number) =>
  apiFetch<TicketDraftResult>(`/tickets/${ticketId}/ai/draft`, { method: "POST" });

export const createTicketSummary = (ticketId: number) =>
  apiFetch<SummaryRow>(`/tickets/${ticketId}/ai/summary`, { method: "POST" });

/** Teks draf → HTML editor: baris kosong = paragraf baru, baris biasa = <br>, semua di-escape. */
export function draftTextToHtml(text: string): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${p.split("\n").map(esc).join("<br>")}</p>`);
  return paragraphs.length ? paragraphs.join("") : "<p></p>";
}
