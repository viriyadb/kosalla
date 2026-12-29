/**
 * Kotak putih yang terangkat dari latar halaman: garis tipis + bayangan lembut.
 * Dipakai untuk semua isi halaman supaya tidak menyatu dengan latar abu-abu.
 */
export const SURFACE =
  "rounded-2xl border border-[var(--k-line,#d3dddd)] bg-white shadow-[0_1px_2px_rgba(14,74,79,0.07),0_6px_18px_-6px_rgba(14,74,79,0.14)]";

/** Kotak putih berisi daftar baris bergaris; garis baris terakhir disembunyikan. */
export const LIST_SURFACE = `${SURFACE} px-5 [&>:last-child]:border-b-0 [&>ul>:last-child]:border-b-0`;
