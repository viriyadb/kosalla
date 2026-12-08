// Paket penugasan (fase 2): mention rekan di catatan internal (fitur 14).
import { apiFetch } from "@/lib/api";

export type MentionUser = { id: number; name: string };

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
