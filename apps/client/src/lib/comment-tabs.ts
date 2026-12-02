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

export function countInternal(comments: { is_internal: boolean }[]): number {
  return comments.filter((c) => c.is_internal).length;
}
