import { apiFetch } from "@/lib/api";

/**
 * Saran artikel KB dari subject tiket (fitur 12, tanpa AI). Aturan kata kunci
 * sama dengan server (PortalKbController::suggest).
 */

const STOPWORDS = new Set([
  "yang", "dan", "di", "ke", "dari", "setelah", "sebelum", "tidak", "bisa", "saat", "untuk", "pada",
  "ini", "itu", "ada", "sudah", "saya", "kami", "dengan", "atau", "jadi", "juga", "masih", "sejak",
  "tolong", "mohon", "kenapa", "gimana", "bagaimana", "tiap", "setiap",
]);

export type KbSuggestion = {
  id: number;
  title: string;
  slug: string;
  product_name: string | null;
  excerpt: string;
  keywords: string[];
};

export function extractKeywords(subject: string): string[] {
  const words = subject.toLowerCase().split(/[^\p{L}\p{N}]+/u);
  return [...new Set(words.filter((w) => [...w].length >= 3 && !STOPWORDS.has(w)))];
}

export async function fetchKbSuggestions(subject: string): Promise<KbSuggestion[]> {
  if (extractKeywords(subject).length === 0) return [];
  try {
    const res = await apiFetch<{ data: KbSuggestion[] }>(`/portal/kb/suggest?q=${encodeURIComponent(subject)}`);
    return res?.data ?? [];
  } catch {
    return [];
  }
}

export function highlightParts(text: string, keywords: string[]): { text: string; hit: boolean }[] {
  if (keywords.length === 0) return [{ text, hit: false }];
  const escaped = keywords.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return text
    .split(new RegExp(`(${escaped.join("|")})`, "giu"))
    .filter((part) => part !== "")
    .map((part) => ({ text: part, hit: keywords.includes(part.toLowerCase()) }));
}
