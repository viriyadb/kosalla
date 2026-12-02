/**
 * Baris ringkasan di header detail tiket (fitur 7 fase 2): dibuat, ditutup,
 * lama terbuka/penanganan, dan pesan terakhir. Hanya fakta, tanpa warna.
 */

export type TicketFactInput = {
  status: string;
  created_at: string;
  creator_name?: string | null;
  closed_at?: string | null;
  closed_by_name?: string | null;
};

export type CommentFactInput = {
  created_at: string;
  is_internal: boolean;
  user?: { name?: string | null; master_role?: string | null; master_role_id?: number | null } | null;
};

export type TicketFact = { label: string; value: string; by?: string };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function formatDuration(ms: number): string {
  const total = Math.max(0, ms);
  const days = Math.floor(total / DAY);
  const hours = Math.floor((total % DAY) / HOUR);
  const minutes = Math.floor((total % HOUR) / MINUTE);
  if (days) return hours ? `${days} hari ${hours} jam` : `${days} hari`;
  if (hours) return minutes ? `${hours} jam ${minutes} menit` : `${hours} jam`;
  return `${minutes} menit`;
}

export function formatAgo(iso: string, now: Date, fmt: (iso: string) => string): string {
  const diff = Math.max(0, now.getTime() - new Date(iso).getTime());
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)} menit lalu`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)} jam lalu`;
  return fmt(iso);
}

function isViriyaSender(user: CommentFactInput["user"]): boolean {
  const id = Number(user?.master_role_id ?? 0);
  const role = String(user?.master_role ?? "").toLowerCase();
  return id === 1 || id === 2 || role === "superadmin" || role === "viriyastaff";
}

function senderLabel(c: CommentFactInput, viewerIsStaff: boolean): string {
  const name = c.user?.name?.trim() || "Pengguna";
  if (viewerIsStaff) {
    if (c.is_internal) return `${name} (catatan internal)`;
    return isViriyaSender(c.user) ? `${name} (Viriya)` : `${name} (customer)`;
  }
  return isViriyaSender(c.user) ? `${name} (Viriya)` : name;
}

export function ticketFacts(
  ticket: TicketFactInput,
  comments: CommentFactInput[],
  viewerIsStaff: boolean,
  now: Date,
  fmt: (iso: string) => string,
): TicketFact[] {
  const facts: TicketFact[] = [];
  const withBy = (fact: TicketFact, by?: string | null): TicketFact => (by ? { ...fact, by } : fact);

  facts.push(withBy({ label: "Dibuat", value: fmt(ticket.created_at) }, ticket.creator_name));

  // "close" ikut dihitung, sama seperti halaman detail tiket.
  const status = ticket.status.trim().toLowerCase();
  const closed = !!ticket.closed_at || status === "closed" || status === "close";
  if (closed) {
    facts.push(withBy({ label: "Ditutup", value: ticket.closed_at ? fmt(ticket.closed_at) : "" }, ticket.closed_by_name));
    // Tiket lama yang closed tanpa closed_at: durasi tidak diketahui, jangan tampil "Terbuka".
    if (ticket.closed_at) {
      const ms = new Date(ticket.closed_at).getTime() - new Date(ticket.created_at).getTime();
      facts.push({ label: "Lama penanganan", value: formatDuration(ms) });
    }
  } else {
    facts.push({ label: "Terbuka", value: formatDuration(now.getTime() - new Date(ticket.created_at).getTime()) });
  }

  const last = comments.reduce<CommentFactInput | null>(
    (best, c) => (!best || new Date(c.created_at).getTime() > new Date(best.created_at).getTime() ? c : best),
    null,
  );
  if (last) {
    facts.push({ label: "Pesan terakhir:", value: `${senderLabel(last, viewerIsStaff)}, ${formatAgo(last.created_at, now, fmt)}` });
  }

  return facts;
}
