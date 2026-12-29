/**
 * Mode tombol kirim di kotak balasan (lihat ReplySendButtons).
 * Tiket internal tidak punya SLA, jadi "kabar sementara" tidak berarti: satu tombol saja.
 */
export function replyMode({
  staff,
  noteTab,
  internalTicket,
  countsAsHold,
}: {
  staff: boolean;
  noteTab: boolean;
  internalTicket: boolean;
  countsAsHold: boolean;
}): "choice" | "auto-hold" | "plain" {
  if (!staff || noteTab || internalTicket) return "plain";
  return countsAsHold ? "auto-hold" : "choice";
}
