// Label tampilan untuk status dan kategori tiket. Nilai yang disimpan di database
// tetap yang lama (bahasa Inggris); yang diterjemahkan hanya teks di layar.

const STATUS: Record<string, string> = {
  open: "Terbuka",
  in_progress: "Dikerjakan",
  resolved: "Selesai",
  closed: "Ditutup",
};

/** `open` → `Terbuka`; kosong → `-`; status lain tampil apa adanya. */
export function statusLabel(status?: string | null): string {
  const raw = (status ?? "").trim();
  if (!raw) return "-";
  return STATUS[raw.toLowerCase()] ?? raw;
}

/** Pilihan kategori di form Buat tiket: `value` dikirim ke server, `label` yang tampil. */
export const CATEGORY_OPTIONS = [
  { value: "Installation", label: "Instalasi" },
  { value: "General Error", label: "Error umum" },
  { value: "Performance Issue", label: "Masalah performa" },
  { value: "Bug", label: "Bug" },
  { value: "Others", label: "Lainnya" },
] as const;

/** `General Error` → `Error umum`; kosong → `-`; kategori lama yang tidak dikenal tampil apa adanya. */
export function categoryLabel(category?: string | null): string {
  const raw = (category ?? "").trim();
  if (!raw) return "-";
  return CATEGORY_OPTIONS.find((c) => c.value.toLowerCase() === raw.toLowerCase())?.label ?? raw;
}
