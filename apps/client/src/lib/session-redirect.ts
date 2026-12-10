// Ke mana pengguna diarahkan saat sesinya ditolak (revisi T15).

export const INACTIVE_NOTICE = "Akun Anda sudah dinonaktifkan. Hubungi admin perusahaan Anda atau tim Viriya jika ini keliru.";

/** 401 ber-`code` account_inactive → login dengan alasan; selain itu login biasa (kembali ke `next`). */
export function sessionRedirect(status: number, body: unknown, next: string): string {
  const code = (body as { code?: unknown } | null | undefined)?.code;
  if (status === 401 && code === "account_inactive") return "/login?reason=inactive";
  return `/login?next=${encodeURIComponent(next)}`;
}

/** Pesan di halaman login menurut `?reason=`. */
export function loginNotice(reason: string | null | undefined): string | null {
  return reason === "inactive" ? INACTIVE_NOTICE : null;
}
