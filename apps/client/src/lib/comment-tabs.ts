/**
 * Tab percakapan di detail tiket (fitur 13a): staf melihat balasan customer dan
 * catatan internal terpisah. Customer tidak pernah melihat catatan internal
 * (server juga sudah memfilternya; ini pengaman kedua di tampilan).
 */
export type CommentTab = "public" | "internal";

export function visibleComments<T extends { is_internal: boolean }>(
  comments: T[],
  tab: CommentTab,
  viewerIsStaff: boolean,
): T[] {
  if (!viewerIsStaff) return comments.filter((c) => !c.is_internal);
  return comments.filter((c) => c.is_internal === (tab === "internal"));
}

/** API mengirim komentar terbaru dulu; di layar dibaca dari yang lama ke yang baru. */
export function oldestFirst<T extends { id: number; created_at: string }>(comments: T[]): T[] {
  return [...comments].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime() || a.id - b.id);
}

export function countInternal(comments: { is_internal: boolean }[]): number {
  return comments.filter((c) => c.is_internal).length;
}

/**
 * Subjudul kotak percakapan (revisi T8): hanya balasan publik yang dihitung
 * "balasan"; catatan internal disebut terpisah, dan hanya untuk staf.
 */
export function conversationSubtitle(comments: { is_internal: boolean }[], showInternal: boolean): string | undefined {
  const notes = countInternal(comments);
  const replies = comments.length - notes;
  if (replies === 0 && (!showInternal || notes === 0)) return undefined;
  return showInternal && notes > 0 ? `${replies} balasan · ${notes} catatan` : `${replies} balasan`;
}
