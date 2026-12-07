/**
 * Kartu ringkasan di detail tiket (fitur 1 fase 2): 8 fakta yang dihitung dari
 * data tiket dan balasan. Hanya fakta, tanpa warna atau peringatan umur.
 */

type SizedFile = { size?: number | null };

export type TicketFactInput = {
  status: string;
  created_at: string;
  creator_name?: string | null;
  closed_at?: string | null;
  closed_by_name?: string | null;
  attachments?: SizedFile[] | null;
};

export type CommentFactInput = {
  created_at: string;
  is_internal: boolean;
  user?: { name?: string | null; master_role?: string | null; master_role_id?: number | null } | null;
  attachments?: SizedFile[] | null;
};

/** Satu sel kartu: `value` ditulis tebal, `detail` (opsional) tipis di belakangnya. */
export type TicketFact = { label: string; value: string; detail?: string };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NONE = "–";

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

/** Ukuran total lampiran: `9,0 MB` mulai 1 MB, di bawahnya `640 KB` (minimal 1 KB). */
export function formatSize(bytes: number): string {
  // Batas dicek setelah pembulatan KB, supaya 1023,9 KB tidak tampil "1024 KB".
  const kb = Math.max(1, Math.round(bytes / 1024));
  if (kb < 1024) return `${kb} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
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

const time = (iso: string) => new Date(iso).getTime();

function cell(label: string, value: string, detail?: string | null): TicketFact {
  return detail ? { label, value, detail } : { label, value };
}

export function ticketFacts(
  ticket: TicketFactInput,
  comments: CommentFactInput[],
  viewerIsStaff: boolean,
  now: Date,
  fmt: (iso: string) => string,
): TicketFact[] {
  // Customer tidak boleh mendapat apa pun dari catatan internal. Server sudah
  // menyaringnya; di sini dibuang lagi supaya aman kalau datanya bocor.
  const visible = (viewerIsStaff ? comments : comments.filter((c) => !c.is_internal))
    .slice()
    .sort((a, b) => time(a.created_at) - time(b.created_at));
  const pub = visible.filter((c) => !c.is_internal);
  const internalCount = visible.length - pub.length;
  const lastPub = pub.at(-1);
  const last = visible.at(-1);
  const firstResponse = pub.find((c) => isViriyaSender(c.user));

  // "close" ikut dihitung, sama seperti halaman detail tiket.
  const status = ticket.status.trim();
  const closed = !!ticket.closed_at || ["closed", "close"].includes(status.toLowerCase());
  const created = time(ticket.created_at);

  let statusCell: TicketFact;
  if (closed) {
    // Tiket lama yang closed tanpa closed_at: lama penanganan tidak diketahui.
    statusCell = cell("Status", "Closed", ticket.closed_at ? `· ditangani ${formatDuration(time(ticket.closed_at) - created)}` : null);
  } else {
    const label = !status || status.toLowerCase() === "open" ? "Open" : status;
    statusCell = cell("Status", label, `· terbuka ${formatDuration(now.getTime() - created)}`);
  }

  let waiting: TicketFact;
  if (closed) {
    waiting = cell("Menunggu", NONE);
  } else {
    const since = `· sejak ${fmt(lastPub ? lastPub.created_at : ticket.created_at)}`;
    const onViriya = !lastPub || !isViriyaSender(lastPub.user);
    waiting = cell("Menunggu", onViriya ? "Balasan Viriya" : viewerIsStaff ? "Balasan customer" : "Balasan Anda", since);
  }

  // Lampiran tiket + lampiran pesan publik. Lampiran catatan internal tidak dihitung.
  const files = [...(ticket.attachments ?? []), ...pub.flatMap((c) => c.attachments ?? [])];
  const totalBytes = files.reduce((sum, f) => sum + Math.max(0, Number(f.size) || 0), 0);

  return [
    statusCell,
    waiting,
    firstResponse
      ? cell("Respons pertama", formatDuration(time(firstResponse.created_at) - created), "setelah dibuat")
      : cell("Respons pertama", "Belum ada"),
    cell("Dibuat", fmt(ticket.created_at), ticket.creator_name ? `· ${ticket.creator_name}` : null),
    cell(
      "Ditutup",
      closed && ticket.closed_at ? fmt(ticket.closed_at) : NONE,
      closed && ticket.closed_by_name ? `· ${ticket.closed_by_name}` : null,
    ),
    cell("Percakapan", `${pub.length} pesan`, viewerIsStaff && internalCount > 0 ? `· ${internalCount} catatan internal` : null),
    files.length ? cell("Lampiran", `${files.length} file`, `· ${formatSize(totalBytes)}`) : cell("Lampiran", "Tidak ada"),
    last
      ? cell("Pesan terakhir", senderLabel(last, viewerIsStaff), `· ${formatAgo(last.created_at, now, fmt)}`)
      : cell("Pesan terakhir", NONE),
  ];
}
