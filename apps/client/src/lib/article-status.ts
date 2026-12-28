/** Label status artikel di layar; nilai yang dikirim ke API tetap aslinya. "approved" = review yang sudah disetujui. */
const ARTICLE_STATUS_LABEL: Record<string, string> = {
  draft: "Draf",
  review: "Menunggu tinjauan",
  approved: "Disetujui",
  published: "Terbit",
  rejected: "Perlu perbaikan",
  unknown: "Tidak diketahui",
};

export function articleStatusLabel(status?: string | null): string {
  const key = String(status ?? "").toLowerCase();
  return ARTICLE_STATUS_LABEL[key] ?? (key || "-");
}
