/**
 * Syarat password yang tampil saat mengetik. Harus sama persis dengan aturan
 * server: Password::min(8)->mixedCase()->numbers()->symbols() + confirmed.
 * Regex mengikuti Laravel (simbol = \p{Z}|\p{S}|\p{P}, jadi spasi ikut dihitung).
 */
export type PasswordCheckKey = "length" | "upper" | "lower" | "number" | "symbol" | "match";
export type PasswordCheck = { key: PasswordCheckKey; label: string; ok: boolean };

export function passwordChecks(password: string, confirmation: string): PasswordCheck[] {
  return [
    { key: "length", label: "Minimal 8 karakter", ok: [...password].length >= 8 },
    { key: "upper", label: "Ada huruf besar", ok: /\p{Lu}/u.test(password) },
    { key: "lower", label: "Ada huruf kecil", ok: /\p{Ll}/u.test(password) },
    { key: "number", label: "Ada angka", ok: /\p{N}/u.test(password) },
    { key: "symbol", label: "Ada simbol", ok: /[\p{Z}\p{S}\p{P}]/u.test(password) },
    { key: "match", label: "Kedua password sama", ok: password !== "" && password === confirmation },
  ];
}

export function allPasswordChecksPass(checks: PasswordCheck[]): boolean {
  return checks.every((c) => c.ok);
}

/**
 * Peringatan spasi di awal/akhir password (temuan uji 7). Password TIDAK dipotong:
 * spasi tetap sah (sama seperti server), pengguna hanya diingatkan kalau mungkin tidak sengaja.
 */
export function edgeSpaceWarning(password: string): string | null {
  const start = /^\s/.test(password);
  const end = /\s$/.test(password);
  if (!start && !end) return null;
  const where = start && end ? "diawali dan diakhiri" : start ? "diawali" : "diakhiri";
  return `Password ${where} spasi. Spasi ikut menjadi bagian password, pastikan memang disengaja.`;
}
