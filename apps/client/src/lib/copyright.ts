/** `© 2026 Viriya` — tahun ikut tahun berjalan (revisi T10). */
export function copyrightLine(owner: string, now: Date = new Date()): string {
  return `© ${now.getFullYear()} ${owner}`;
}
