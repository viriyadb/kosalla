/**
 * Status 3 tahap yang dilihat customer & staf (redesign "Lacak tiket", SPEC 2026-12-18 §5).
 * Selesai: ditutup. Dikerjakan: sudah ada PIC atau balasan Viriya. Diterima: selain itu.
 */
export type TicketStage = "diterima" | "dikerjakan" | "selesai";

export const STAGE_LABEL: Record<TicketStage, string> = {
  diterima: "Diterima",
  dikerjakan: "Dikerjakan",
  selesai: "Selesai",
};

const CLOSED = ["closed", "close", "resolved"];

export function ticketStage(t: {
  status: string;
  closed_at?: string | null;
  assigned_to?: number | null;
  has_staff_reply?: boolean;
}): TicketStage {
  if (t.closed_at || CLOSED.includes(String(t.status ?? "").trim().toLowerCase())) return "selesai";
  if (t.assigned_to || t.has_staff_reply) return "dikerjakan";
  return "diterima";
}
