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
export type CustomerTicketFilters = {
  /** Kapan tiket dibuat: "d30" = 30 hari terakhir, "y2026" = tahun 2026. */
  period: string;
  priority: string;
  category: string;
};

export const PERIOD_OPTIONS = [
  { value: "d7", label: "7 hari terakhir" },
  { value: "d30", label: "30 hari terakhir" },
  { value: "d90", label: "3 bulan terakhir" },
  { value: "d180", label: "6 bulan terakhir" },
];

type CustomerTicketParams = { stage: ListStage; q: string; page: number } & CustomerTicketFilters;

export function customerTicketQuery({ stage, q, page, period, priority, category }: CustomerTicketParams): string {
  const qs = new URLSearchParams({ page: String(page), per_page: "20" });
  if (stage !== "semua") qs.set("stage", stage);
  if (q.trim()) qs.set("q", q.trim());
  if (period) qs.set(period.startsWith("y") ? "year" : "days", period.slice(1));
  if (priority) qs.set("priority", priority);
  if (category) qs.set("category", category);
  return qs.toString();
}

export function getCustomerTickets(params: CustomerTicketParams) {
  return apiFetch<CustomerTicketPage>(`/portal/tickets?${customerTicketQuery(params)}`);
}
