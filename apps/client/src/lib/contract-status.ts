export type ContractDisplayStatus = "active" | "upcoming" | "expired" | "terminated";

/**
 * Status kontrak untuk TAMPILAN, sama dengan aturan server (EnsureActiveContract): aktif bila status
 * "active" dan tanggal hari ini (UTC) di antara tanggal mulai dan tanggal akhir, keduanya termasuk.
 * Dibandingkan per tanggal, bukan per jam. Jangan dikirim ke API: "upcoming" tidak dikenal di sana.
 */
export function contractDisplayStatus(
  c: { status: string; start_date: string; end_date: string },
  now: Date
): ContractDisplayStatus {
  if (c.status !== "active") return c.status as ContractDisplayStatus;
  const today = now.toISOString().slice(0, 10);
  if (c.end_date.slice(0, 10) < today) return "expired";
  if (c.start_date.slice(0, 10) > today) return "upcoming";
  return "active";
}
