// Statistik tiket di dashboard Admin (fitur 19 fase 2).
import { apiFetch } from "@/lib/api";

export type StatsRange = "d30" | "m6" | "m12" | "all" | "custom";
export type StatsBucket = { start: string; end: string; label: string; partial: boolean; in: number; out: number };
export type StatsProduct = { id: number | null; name: string; in: number; open: number };
export type TicketStats = {
  granularity: "d" | "w" | "m";
  from: string;
  to: string;
  buckets: StatsBucket[];
  summary: { in: number; out: number; open_now: number; avg_resolution_hours: number | null };
  products: StatsProduct[];
};
export type StatsFilter = {
  range: StatsRange;
  from?: string;
  to?: string;
  organizationId?: number;
  /** 0 = Tanpa produk */
  productId?: number;
};

export async function getTicketStats(f: StatsFilter): Promise<TicketStats> {
  const qs = new URLSearchParams({ range: f.range });
  if (f.range === "custom") {
    if (f.from) qs.set("from", f.from);
    if (f.to) qs.set("to", f.to);
  }
  if (f.organizationId !== undefined) qs.set("organization_id", String(f.organizationId));
  if (f.productId !== undefined) qs.set("product_id", String(f.productId));
  return apiFetch<TicketStats>(`/admin/ticket-stats?${qs.toString()}`);
}

/** Kalimat di atas grafik: tiket terbuka bertambah/berkurang berapa di rentang itu. */
export function openTrendSentence(inCount: number, outCount: number): string {
  if (inCount > outCount) return `Yang masuk lebih banyak ${inCount - outCount}, jadi tiket terbuka bertambah ${inCount - outCount}.`;
  if (inCount < outCount) return `Yang selesai lebih banyak ${outCount - inCount}, jadi tiket terbuka berkurang ${outCount - inCount}.`;
  return "Sama banyak, jadi jumlah tiket terbuka tetap.";
}

/** "5 jam", "2 hari", "2 hari 2 jam" (24 jam per hari). */
export function durationHours(h: number | null): string {
  if (h === null) return "–";
  if (h < 24) return `${Math.round(h)} jam`;
  const d = Math.floor(h / 24);
  const r = Math.round(h - d * 24);
  return r ? `${d} hari ${r} jam` : `${d} hari`;
}

/** Sumbu Y yang rapi (sekitar 4 garis) seperti mockup. */
export function niceScale(max: number): { step: number; top: number } {
  const raw = Math.max(1, max) / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  // Jumlah tiket selalu bulat, jadi langkah sumbu minimal 1.
  const step = Math.max(1, [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? p * 10);
  return { step, top: Math.ceil(Math.max(1, max) / step) * step };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

/** "9 Nov – 8 Des 2026"; tahun ditulis di kedua sisi hanya kalau berbeda. Input YYYY-MM-DD. */
export function rangeLabel(from: string, to: string): string {
  const parse = (d: string) => {
    const [y, m, day] = d.split("-").map(Number);
    return { y, m, day };
  };
  const a = parse(from);
  const b = parse(to);
  const fmt = (d: { y: number; m: number; day: number }, withYear: boolean) => `${d.day} ${MONTHS[d.m - 1]}${withYear ? ` ${d.y}` : ""}`;
  if (from === to) return fmt(b, true);
  return `${fmt(a, a.y !== b.y)} – ${fmt(b, true)}`;
}
