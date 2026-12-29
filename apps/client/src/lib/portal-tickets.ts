// Daftar "Tiket saya" customer (redesign "Lacak tiket", SPEC 2026-12-18 §6.4).
import { apiFetch } from "@/lib/api";
import type { HomeTicketRow } from "@/lib/portal-home";

export type ListStage = "berjalan" | "selesai" | "semua";

export type CustomerTicketRow = HomeTicketRow & {
  project_info: { id: number; name: string } | null;
};

export type CustomerTicketPage = {
  data: CustomerTicketRow[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
  stage_counts: Record<ListStage, number>;
  /** Tahun (WIB) yang bisa dipilih, dari server, terbaru dulu. */
  years?: number[];
};

/** "" = tidak disaring. */
export type CustomerTicketFilters = { year: string; priority: string; category: string };

export function getCustomerTickets({ stage, q, page, year, priority, category }: { stage: ListStage; q: string; page: number } & CustomerTicketFilters) {
  const qs = new URLSearchParams({ page: String(page), per_page: "20" });
  if (stage !== "semua") qs.set("stage", stage);
  if (q.trim()) qs.set("q", q.trim());
  if (year) qs.set("year", year);
  if (priority) qs.set("priority", priority);
  if (category) qs.set("category", category);
  return apiFetch<CustomerTicketPage>(`/portal/tickets?${qs.toString()}`);
}
