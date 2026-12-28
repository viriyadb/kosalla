// Paket penugasan (fase 2): mention rekan di catatan internal (fitur 14).
import { apiFetch } from "@/lib/api";

/** `team`: label tim / peran dari server (mis. "Divisi Database", "PM proyek", "CEO"). */
export type MentionUser = { id: number; name: string; team?: string };

/** Sama dengan TicketMention::MAX_PER_NOTE di API. */
export const MAX_MENTIONS = 10;

export async function getMentionCandidates(ticketId: number | string): Promise<MentionUser[]> {
  const res = await apiFetch<{ data?: MentionUser[] }>(`/portal/tickets/${ticketId}/mention-candidates`);
  return res?.data ?? [];
}

/** Kandidat yang cocok dengan $q (nama, tanpa beda huruf besar) dan belum dipilih. */
export function filterCandidates(all: MentionUser[], q: string, chosen: MentionUser[]): MentionUser[] {
  const needle = q.trim().toLowerCase();
  const taken = new Set(chosen.map((u) => u.id));
  return all.filter((u) => !taken.has(u.id) && (!needle || u.name.toLowerCase().includes(needle)));
}

export function appendMentions(fd: FormData, chosen: MentionUser[]): void {
  for (const u of chosen) fd.append("mention_ids[]", String(u.id));
}

/** "@Sari, @Budi" untuk baris "Menyebut:" di catatan. */
export function mentionLine(mentions: MentionUser[]): string {
  return mentions.map((m) => `@${m.name}`).join(", ");
}

/**
 * Teks sebelum kursor diakhiri "@kata" → kata yang sedang dicari (boleh kosong).
 * "@" harus di awal atau setelah spasi (bukan e-mail), maksimal 3 kata, tanpa spasi ganda.
 */
export function mentionQueryAt(textBefore: string): string | null {
  const m = /(?:^|\s)@([\p{L}\p{N}.' ]{0,40})$/u.exec(textBefore);
  if (!m) return null;
  const q = m[1];
  if (/\s{2}/.test(q) || q.trim().split(/\s+/).filter(Boolean).length > 3) return null;
  return q;
}

const LIST_WIDTH = 260;
const LIST_MIN_ROOM = 160;

/**
 * Posisi daftar rekan di dalam kotak editor (kotaknya memotong isi yang keluar).
 * Di bawah kursor; dibuka ke atas bila ruang bawah sempit, mis. baris terakhir kotak pendek.
 */
export function mentionListPosition(
  box: { left: number; top: number; bottom: number; width: number },
  caret: { left: number; top: number; bottom: number }
): { left: number; top?: number; bottom?: number; maxHeight: number } {
  const left = Math.max(8, Math.min(caret.left - box.left, box.width - LIST_WIDTH));
  const below = box.bottom - caret.bottom - 8;
  const above = caret.top - box.top - 8;
  return below < LIST_MIN_ROOM && above > below
    ? { left, bottom: box.bottom - caret.top + 4, maxHeight: above }
    : { left, top: caret.bottom - box.top + 4, maxHeight: below };
}

const escapeHtml = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const escapeRe = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const plainText = (html: string) =>
  html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"');

/** Rekan yang disebut tapi "@Nama"-nya tidak tertulis di isi catatan (dipilih lewat tombol Sebut rekan). */
export function mentionsNotInBody(bodyHtml: string, mentions: MentionUser[]): MentionUser[] {
  const text = plainText(bodyHtml);
  return mentions.filter((m) => !text.includes(`@${m.name}`));
}

/** Tandai "@Nama" rekan yang disebut di HTML isi catatan (kelas kos-mention). Nama di-escape. */
export function highlightMentions(bodyHtml: string, mentions: MentionUser[]): string {
  return mentions.reduce((html, m) => {
    const token = escapeHtml(`@${m.name}`);
    return html.replace(new RegExp(escapeRe(token), "g"), `<span class="kos-mention">${token}</span>`);
  }, bodyHtml);
}
