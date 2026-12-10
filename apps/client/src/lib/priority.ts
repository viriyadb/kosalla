// Label & warna prioritas tiket (revisi T1). Sama dengan EmailFormat::PRIORITY di API.

const LABEL: Record<string, string> = {
  low: "Rendah",
  normal: "Normal",
  medium: "Sedang",
  high: "Tinggi",
  urgent: "Mendesak",
};

/** `high` → `Tinggi`; kosong → `-`; nilai lain → huruf pertama besar. */
export function priorityLabel(priority?: string | null): string {
  const key = (priority ?? "").trim().toLowerCase();
  if (!key) return "-";
  return LABEL[key] ?? key.charAt(0).toUpperCase() + key.slice(1);
}

/** Kelas pil prioritas (latar, teks, border). */
export const PRIORITY_CLS: Record<string, string> = {
  urgent: "bg-rose-50 text-rose-700 border-rose-200",
  high: "bg-rose-50 text-rose-700 border-rose-200",
  medium: "bg-amber-50 text-amber-700 border-amber-200",
  normal: "bg-sky-50 text-sky-700 border-sky-200",
  low: "bg-slate-50 text-slate-600 border-slate-200",
};
