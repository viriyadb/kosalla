// Label giliran SLA untuk daftar staf (redesign portal, SPEC 2026-12-18). Customer tidak melihatnya.

export type RunningSla = { side: "viriya" | "customer" | "work"; minutes_left: number | null; late: boolean };

/** 35 → "35 mnt", 125 → "2j 05m", ≥ 1 hari → "8 hari". */
function span(m: number): string {
  if (m >= 24 * 60) return `${Math.floor(m / (24 * 60))} hari`;
  return m < 60 ? `${m} mnt` : `${Math.floor(m / 60)}j ${String(m % 60).padStart(2, "0")}m`;
}

export function slaLabel(sla: RunningSla | null | undefined): { text: string; tone: "late" | "soon" | "muted" | "work" } {
  if (!sla) return { text: "Tanpa SLA", tone: "muted" };
  if (sla.side === "work") return { text: "Dikerjakan Viriya", tone: "work" };
  if (sla.side === "customer") return { text: "Giliran customer", tone: "muted" };
  const left = sla.minutes_left ?? 0;
  if (sla.late || left < 0) return { text: `Lewat ${span(Math.abs(left))}`, tone: "late" };
  return { text: `${span(left)} lagi`, tone: left <= 60 ? "soon" : "muted" };
}

/** Warna teks per nada label (beranda staf, Tiket Saya). */
export const SLA_TONE_CLS: Record<ReturnType<typeof slaLabel>["tone"], string> = {
  late: "text-[var(--k-signal)]",
  soon: "text-[#8a5a10]",
  muted: "text-[var(--k-muted)] font-medium",
  work: "text-[var(--k-petrol)]",
};
