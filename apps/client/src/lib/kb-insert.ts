// Sisipkan artikel KB di balasan (fitur 21 fase 2).
import { apiFetch } from "@/lib/api";

export type KbCandidate = { id: number; title: string; slug: string; product_name: string | null; uses: number };
export type KbCardArticle = { id: number; title: string; slug: string; product_name: string | null };
export type KbArticleBody = KbCardArticle & { body_html: string; applies_to_version: string | null; published_at: string | null };

/** Sama dengan KbInsertService::MAX_PER_REPLY di API. */
export const MAX_ARTICLES = 3;

/** Tanpa q: saran dari subject tiket. Dengan q: cari judul. */
export async function getKbCandidates(ticketId: number | string, q = ""): Promise<KbCandidate[]> {
  const query = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
  const res = await apiFetch<{ data?: KbCandidate[] }>(`/portal/tickets/${ticketId}/kb-candidates${query}`);
  return res?.data ?? [];
}

export async function getTicketArticle(ticketId: number | string, articleId: number): Promise<KbArticleBody> {
  const res = await apiFetch<{ data: KbArticleBody }>(`/tickets/${ticketId}/articles/${articleId}`);
  return res.data;
}

export function appendArticles(fd: FormData, chosen: KbCardArticle[]): void {
  for (const a of chosen) fd.append("kb_article_ids[]", String(a.id));
}

export function usesLabel(n: number): string {
  return n > 0 ? `Dipakai di ${n} tiket` : "Belum pernah dipakai";
}
