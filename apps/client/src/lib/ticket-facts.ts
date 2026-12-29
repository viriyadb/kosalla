/**
 * Kartu ringkasan di detail tiket (fitur 1 fase 2): 8 fakta yang dihitung dari
 * data tiket dan balasan. Hanya fakta, tanpa warna atau peringatan umur.
 */

import { durationLabel } from "@/lib/sla";

type SizedFile = { size?: number | null };

export type TicketFactInput = {
  status: string;
  created_at: string;
  creator_name?: string | null;
  closed_at?: string | null;
  closed_by_name?: string | null;
  attachments?: SizedFile[] | null;
  /** Tiket internal: dua pihak = pelapor (pembuat tiket) ↔ tim tujuan (RND). */
  internal?: { reporterId: number; teamName: string | null } | null;
  /** Jam pengerjaan yang diisi staf; tidak pernah ada untuk customer. */
  work?: { minutes: number } | null;
};

export type CommentFactInput = {
  created_at: string;
  user_id?: number | null;
  is_internal: boolean;
  /** SLA dua arah (G3): balasan staf "masih kami kerjakan", giliran tetap di Viriya. */
  sla_hold?: boolean | null;
  user?: { name?: string | null; master_role?: string | null; master_role_id?: number | null } | null;
  attachments?: SizedFile[] | null;
};

/**
 * Satu sel kartu: `value` ditulis tebal, `detail` (opsional) tipis di belakangnya.
 * `empty`: belum ada isinya ("belum ada", "tidak ada"), ditampilkan abu-abu.
 * `note`: keterangan kecil di bawah nilai; `action`: tombol jam pengerjaan di belakangnya.
 */
export type TicketFact = { label: string; value: string; detail?: string; empty?: boolean; note?: string; action?: "isi" | "ubah" };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

/** "8 Des, 13.32"; tahun ditulis hanya kalau bukan tahun `now` ("21 Nov 2025, 08.30"). Waktu lokal browser. */
export function shortDateTime(iso: string, now: Date): string {
  if (!iso) return "–";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "–";
  const pad = (n: number) => String(n).padStart(2, "0");
  const year = d.getFullYear() === now.getFullYear() ? "" : ` ${d.getFullYear()}`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${year}, ${pad(d.getHours())}.${pad(d.getMinutes())}`;
}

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

function senderLabel(c: CommentFactInput, viewerIsStaff: boolean, internal?: TicketFactInput["internal"]): string {
  const name = c.user?.name?.trim() || "Pengguna";
  if (internal && !c.is_internal) {
    return c.user_id === internal.reporterId ? `${name} (pelapor)` : `${name} (${internal.teamName ?? "tim tujuan"})`;
  }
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

/** Sel yang belum ada isinya: kalimat biasa, ditampilkan abu-abu. */
function emptyCell(label: string, value: string, detail?: string | null): TicketFact {
  return { ...cell(label, value, detail), empty: true };
}

export function ticketFacts(
  ticket: TicketFactInput,
  comments: CommentFactInput[],
  viewerIsStaff: boolean,
  now: Date,
  fmt: (iso: string) => string,
  canSetWorkHours = false,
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
  const internal = ticket.internal ?? null;
  // Tiket internal: "pihak yang menjawab" = siapa pun selain pelapor.
  const isResponder = (c: CommentFactInput) => (internal ? c.user_id !== internal.reporterId : isViriyaSender(c.user));
  const firstResponse = pub.find(isResponder);

  // "close" ikut dihitung, sama seperti halaman detail tiket.
  const status = ticket.status.trim();
  const closed = !!ticket.closed_at || ["closed", "close"].includes(status.toLowerCase());
  const created = time(ticket.created_at);

  // Status sendiri ada di lencana di samping judul; sel pertama cukup lamanya.
  // Jam pengerjaan hanya untuk staf: bisa diisi selama terbuka, hanya ditampilkan setelah ditutup.
  const work = viewerIsStaff ? (ticket.work ?? null) : null;
  let lengthCell: TicketFact;
  if (closed) {
    // Tiket lama yang closed tanpa closed_at: lama penanganan tidak diketahui.
    lengthCell = ticket.closed_at
      ? cell("Ditangani", formatDuration(time(ticket.closed_at) - created))
      : emptyCell("Ditangani", "tidak tercatat");
    if (work) {
      const recorded = lengthCell;
      lengthCell = cell("Ditangani", durationLabel(work.minutes), "· diisi manual");
      if (!recorded.empty) lengthCell.note = `Tercatat di tiket: ${recorded.value}.`;
    }
  } else {
    lengthCell = cell("Terbuka", formatDuration(now.getTime() - created));
    const canSet = viewerIsStaff && canSetWorkHours;
    if (work) lengthCell.note = `Jam pengerjaan: ${durationLabel(work.minutes)}, dipakai setelah tiket ditutup.`;
    else if (canSet) lengthCell.note = "Dikerjakan di luar tiket?";
    if (canSet) lengthCell.action = work ? "ubah" : "isi";
  }

  let waiting: TicketFact;
  if (closed) {
    waiting = emptyCell("Menunggu", "tidak ada");
  } else {
    const since = `· sejak ${fmt(lastPub ? lastPub.created_at : ticket.created_at)}`;
    const onViriya = !lastPub || !isResponder(lastPub);
    if (internal) {
      // Tanpa SLA dan tanpa customer: giliran pelapor ↔ tim tujuan.
      waiting = cell("Menunggu", onViriya ? `Balasan ${internal.teamName ?? "tim tujuan"}` : "Balasan pelapor", since);
    } else if (!onViriya && lastPub?.sla_hold) {
      // Sama dengan kartu SLA: "kami cek dulu" belum memindahkan giliran ke customer.
      waiting = cell("Menunggu", viewerIsStaff ? "Viriya (masih dikerjakan)" : "Balasan Viriya", since);
    } else {
      waiting = cell("Menunggu", onViriya ? "Balasan Viriya" : viewerIsStaff ? "Balasan customer" : "Balasan Anda", since);
    }
  }

  // Lampiran tiket + lampiran pesan publik. Lampiran catatan internal tidak dihitung.
  const files = [...(ticket.attachments ?? []), ...pub.flatMap((c) => c.attachments ?? [])];
  const totalBytes = files.reduce((sum, f) => sum + Math.max(0, Number(f.size) || 0), 0);

  const closer = closed && ticket.closed_by_name ? `· ${ticket.closed_by_name}` : null;
  const internalNote = viewerIsStaff && internalCount > 0 ? `· ${internalCount} catatan internal` : null;

  return [
    lengthCell,
    waiting,
    firstResponse
      ? cell("Respons pertama", formatDuration(time(firstResponse.created_at) - created), "setelah dibuat")
      : emptyCell("Respons pertama", "belum ada"),
    cell("Dibuat", fmt(ticket.created_at), ticket.creator_name ? `· ${ticket.creator_name}` : null),
    !closed
      ? emptyCell("Ditutup", "belum")
      : ticket.closed_at
        ? cell("Ditutup", fmt(ticket.closed_at), closer)
        : emptyCell("Ditutup", "tidak tercatat", closer),
    pub.length
      ? cell("Percakapan", `${pub.length} pesan`, internalNote)
      : emptyCell("Percakapan", "belum ada pesan", internalNote),
    files.length ? cell("Lampiran", `${files.length} file`, `· ${formatSize(totalBytes)}`) : emptyCell("Lampiran", "tidak ada"),
    last
      ? cell("Pesan terakhir", senderLabel(last, viewerIsStaff, internal), `· ${formatAgo(last.created_at, now, fmt)}`)
      : emptyCell("Pesan terakhir", "belum ada"),
  ];
}
