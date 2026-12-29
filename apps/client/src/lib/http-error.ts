// src/lib/http-error.ts
// Pesan error yang mudah dimengerti pengguna, dipakai semua pembungkus fetch.
// Pesan dari server (field `message`) selalu didahulukan; daftar ini hanya
// cadangan saat server tidak memberi pesan (mis. halaman error HTML / koneksi putus).

export const SERVER_ERROR = "Terjadi gangguan di server. Coba lagi beberapa saat; bila masih terjadi, hubungi admin Viriya.";
export const NETWORK_ERROR = "Tidak bisa terhubung ke server. Periksa koneksi internet Anda lalu coba lagi.";

const BY_STATUS: Record<number, string> = {
  400: "Permintaan tidak valid. Periksa kembali isian Anda.",
  401: "Sesi Anda sudah berakhir. Silakan masuk lagi.",
  403: "Anda tidak punya akses untuk tindakan ini.",
  404: "Data tidak ditemukan atau sudah dihapus.",
  409: "Data ini masih terhubung dengan data lain, jadi belum bisa diubah atau dihapus.",
  413: "Ukuran kiriman melebihi batas server. Perkecil file lalu coba lagi.",
  419: "Halaman sudah terlalu lama dibuka. Muat ulang halaman lalu coba lagi.",
  422: "Isian belum benar. Periksa kembali lalu coba lagi.",
  429: "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.",
};

/** Pesan untuk respons gagal: pesan server bila ada, selain itu menurut kode status. */
export function httpErrorMessage(status: number, data?: unknown): string {
  const msg = (data as { message?: unknown } | null | undefined)?.message;
  if (typeof msg === "string" && msg.trim()) return msg;
  if (BY_STATUS[status]) return BY_STATUS[status];
  if (status >= 500) return SERVER_ERROR;
  return `Permintaan gagal (kode ${status}). Coba lagi.`;
}

/**
 * Pesan pertama per kolom dari error 422 Laravel (`errors` ditempel apiFetch).
 * Error tanpa `errors` → objek kosong.
 */
export function fieldErrors(e: unknown): Record<string, string> {
  const errors = (e as { errors?: unknown } | null | undefined)?.errors;
  if (!errors || typeof errors !== "object") return {};
  const out: Record<string, string> = {};
  for (const [field, msgs] of Object.entries(errors as Record<string, unknown>)) {
    const first = Array.isArray(msgs) ? msgs[0] : msgs;
    if (typeof first === "string" && first.trim()) out[field] = first;
  }
  return out;
}

/** `fetch` yang mengganti error jaringan ("Failed to fetch") dengan pesan yang mudah dimengerti. */
export async function fetchOrExplain(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new Error(NETWORK_ERROR);
  }
}
