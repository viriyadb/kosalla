"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  RotateCcw,
  ClipboardList,
  FileText,
  Paperclip,
  MessageSquare,
  Download,
  XCircle,
  Share2,
  Loader2,
  Lock,
  Timer,
} from "lucide-react";
import { apiFetch, apiUpload, downloadWithAuth } from "@/lib/api";
import AttachmentPicker from "@/components/portal/AttachmentPicker";
import { useUploadQueue } from "@/hooks/useUploadQueue";
import { missingUploadIds } from "@/lib/uploads";
import { TicketPdfButton } from "@/components/portal/TicketPdfButton";
import RichTextEditor from "@/components/portal/RichTextEditor";
import TicketAssignmentCard from "@/components/portal/TicketAssignmentCard";
import TicketHistory from "@/components/portal/TicketHistory";
import TicketSlaCard from "@/components/portal/TicketSlaCard";
import WorkHoursDialog from "@/components/portal/WorkHoursDialog";
import { getTicketSla } from "@/lib/sla";
import type { TicketWork } from "@/lib/work-hours";
import InternalTicketNotice from "@/components/portal/InternalTicketNotice";
import { PROSE } from "@/lib/prose";
import { internalCommentBadge } from "@/lib/internal-tickets";
import PreTicketConversation from "@/components/assistant/PreTicketConversation";
import TicketAiDraft from "@/components/ticket-ai/TicketAiDraft";
import TicketAiSummaryCard from "@/components/ticket-ai/TicketAiSummaryCard";
import { getTicketAi, type TicketAiFlags } from "@/lib/ticket-ai";
import KbInsertPicker from "@/components/portal/KbInsertPicker";
import KbArticleCard from "@/components/portal/KbArticleCard";
import { appendArticles, type KbCandidate, type KbCardArticle } from "@/lib/kb-insert";
import type { TicketAssignment } from "@/lib/ticket-assignment";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { conversationSubtitle, countInternal, oldestFirst, visibleComments, type CommentTab } from "@/lib/comment-tabs";
import { ConversationTabs } from "@/components/portal/ConversationTabs";
import { shortDateTime, ticketFacts } from "@/lib/ticket-facts";
import { SURFACE } from "@/lib/surface";
import { TicketFacts } from "@/components/portal/TicketFacts";
import MentionPicker from "@/components/portal/MentionPicker";
import { MAX_MENTIONS, appendMentions, getMentionCandidates, highlightMentions, mentionLine, mentionsNotInBody, type MentionUser } from "@/lib/mentions";
import { priorityLabel } from "@/lib/priority";
import { categoryLabel, statusLabel } from "@/lib/ticket-labels";
import { markTicketRead } from "@/lib/inbox";
import ReplySendButtons from "@/components/portal/ReplySendButtons";
import { replyMode } from "@/lib/reply-mode";
import Link from "next/link";
import TicketTrack from "@/components/portal/TicketTrack";
import CustomerTicketAside from "@/components/portal/ticket/CustomerTicketAside";
import { ticketStage } from "@/lib/ticket-stage";

/* ─── Types ─────────────────────────────────────────────────────────────── */

type Attachment = {
  id: number;
  original_name: string;
  size: number;
  download_url: string;
  mime_type?: string;
};

type Ticket = {
  id: number;
  organization_id?: number | null;
  ticket_number: string;
  subject: string;
  status: string;
  created_at: string;
  closed_at?: string | null;
  closed_by_name?: string | null;
  description_html: string;
  category?: string | null;
  priority?: string | null;
  tagging_word?: string | null;
  requested_resolution_date?: string | null;
  expected_date?: string | null;
  version?: string | null;
  build_no?: string | null;
  patch_no?: string | null;
  module?: string | null;
  error_code?: string | null;
  severity?: string | null;
  project?: string | null;
  /** Proyek dari project_id (redesign §6.5); `project` di atas = teks bebas lama. */
  project_info?: { id: number; name: string } | null;
  customer?: string | null;
  complete_ps?: boolean | null;
  schedule_comment?: string | null;
  organization?: { id: number; name: string } | null;
  inventory_item?: { id: number; name: string } | null;
  inventory_item_name?: string | null;
  reporter_name?: string | null;
  user?: { id: number; name?: string | null } | null;
  creator?: { id: number; name?: string | null } | null;
  assignee?: { id: number; name?: string | null; email?: string | null } | null;
  attachments?: Attachment[];
  attachments_count?: number;
  team_group_id?: number | null;
  can_transfer?: boolean;
  // Paket penugasan (staf saja; customer = null/false)
  team_group?: { id: number; name: string } | null;
  // Tiket internal staf Viriya ke tim tujuan (RND)
  is_internal?: boolean;
  /** Tiket internal: divisi aktif pelapor ("Pelapor · <divisi>"). */
  reporter_team?: string | null;
  assignment?: TicketAssignment | null;
  can_change_pic?: boolean;
  can_close?: boolean;
  /** Revisi B4: balasan user ini otomatis "Masih kami kerjakan" (bukan PIC/TL). */
  reply_counts_as_hold?: boolean;
  /** Jam pengerjaan (staf saja; kedua kunci tidak ada untuk customer). */
  work?: TicketWork | null;
  /** false untuk tiket tertutup, tiket internal, dan yang tidak berhak. */
  can_set_work_hours?: boolean;
};

type TransferTarget = {
  id: number;
  name: string;
  has_lead: boolean;
};

type MeUser = {
  id: number;
  master_role_id?: number | null;
  master_role?: string | null;
  name?: string | null;
  email?: string | null;
};

type UserLite = {
  id: number;
  name: string;
  email: string;
  master_role?: string | null;
  master_role_id?: number | null;
  organization_id?: number | null;
  organization?: string | null;
};

type CommentAttachment = {
  id: number;
  original_name: string;
  size: number;
  mime_type: string;
  created_at: string;
  download_url: string;
  uploader?: UserLite | null;
};

type Comment = {
  id: number;
  ticket_id: number;
  user_id: number;
  is_internal: boolean;
  body: string;
  created_at: string;
  user: UserLite;
  attachments: CommentAttachment[];
  /** Rekan yang disebut (fitur 14), hanya di catatan internal. */
  mentions?: MentionUser[];
  /** Artikel KB yang disisipkan (fitur 21), hanya di balasan publik. */
  articles?: KbCardArticle[];
};

/* ─── Helpers ────────────────────────────────────────────────────────────── */

function fmtDate(iso?: string) {
  if (!iso) return "-";
  try {
    return new Date(iso).toLocaleString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function fmtDateShort(iso?: string) {
  if (!iso) return "-";
  try {
    return new Date(iso).toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

function fmtBytes(n?: number) {
  if (!n && n !== 0) return "-";
  const kb = 1024;
  const mb = kb * 1024;
  if (n >= mb) return `${(n / mb).toFixed(2)} MB`;
  if (n >= kb) return `${(n / kb).toFixed(2)} KB`;
  return `${n} B`;
}

function stripHtmlToText(html: string) {
  return String(html || "")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function hasImageTag(html: string) {
  return /<img\b/i.test(String(html || ""));
}

function isInternal(me: MeUser | null) {
  const id = Number(me?.master_role_id ?? 0);
  const name = String(me?.master_role ?? "").toLowerCase();
  return id === 1 || id === 2 || name === "superadmin" || name === "viriyastaff";
}

function isViriyaUser(user: UserLite): boolean {
  const id = Number(user?.master_role_id ?? 0);
  const name = String(user?.master_role ?? "").toLowerCase();
  return id === 1 || id === 2 || name === "superadmin" || name === "viriyastaff";
}

function nameInitials(name?: string | null): string {
  return (
    String(name ?? "")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}


/** Tombol sekunder di kepala halaman; hanya "Tutup tiket" yang berwarna penuh. */
const HEADER_BTN =
  "inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border border-[var(--k-line)] bg-white px-4 py-2 text-sm font-semibold text-[var(--k-ink)] transition-colors hover:bg-[var(--k-paper)] disabled:opacity-60";

/* ─── Sub-components ─────────────────────────────────────────────────────── */

function BusyOverlay({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/30 backdrop-blur-sm"
      aria-busy="true"
      role="status"
    >
      <div className="w-[360px] rounded-2xl border border-slate-200 bg-white px-6 py-5 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="size-5 animate-spin rounded-full border-2 border-slate-200 border-t-teal-600" />
          <p className="text-sm font-semibold text-slate-900">{title}</p>
        </div>
        {subtitle && <p className="mt-1 text-xs text-slate-500">{subtitle}</p>}
      </div>
    </div>
  );
}

function SectionCard({
  icon,
  iconBg,
  iconColor,
  title,
  subtitle,
  children,
}: {
  icon: React.ReactNode;
  iconBg: string;
  iconColor: string;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn(SURFACE, "overflow-hidden")}>
      <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
        <div
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-lg",
            iconBg,
            iconColor
          )}
        >
          {icon}
        </div>
        <h2 className="text-base font-bold text-[var(--k-ink)]">
          {title}
        </h2>
        {subtitle && (
          <span className="text-[13px] text-[var(--k-muted)]">{subtitle}</span>
        )}
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

/** Isian yang selalu tampil di "Tentang tiket ini" walau kosong. */
const ALWAYS_SHOWN = ["Organisasi", "Nomor tiket", "Status", "Prioritas"];

function isEmptyValue(value?: string | null) {
  return ["", "-", "n/a", "belum diisi"].includes(String(value ?? "").trim().toLowerCase());
}

/** Satu baris keterangan di dalam <dl>; gaya label dan nilai sama dengan CustomerTicketAside. */
function InfoRow({ label, value }: { label: string; value: string }) {
  const empty = isEmptyValue(value);
  return (
    <div className="flex flex-col gap-0.5 border-b border-[var(--k-line)] py-2.5 first:pt-0 last:border-b-0 last:pb-0">
      <dt className="text-[13px] text-[var(--k-muted)]">{label}</dt>
      <dd className={cn("break-words", empty ? "text-[var(--k-muted)]" : "font-semibold text-[var(--k-ink)]")}>
        {empty ? "Belum diisi" : value}
      </dd>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const s = status?.toLowerCase();
  const cls =
    s === "closed"
      ? "bg-slate-100 text-slate-700"
      : s === "open"
      ? "bg-green-100 text-green-700"
      : "bg-blue-100 text-blue-600";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold",
        cls
      )}
    >
      <span className="size-1.5 rounded-full bg-current" />
      {statusLabel(status)}
    </span>
  );
}

const EMPTY_BODY = "<p></p>";

/* ─── Main page ──────────────────────────────────────────────────────────── */

export default function TicketDetailPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const ticketId = params?.id;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [ticket, setTicket] = useState<Ticket | null>(null);

  const [meUser, setMeUser] = useState<MeUser | null>(null);
  const [meLoading, setMeLoading] = useState(true);

  const [commentsLoading, setCommentsLoading] = useState(false);
  const [comments, setComments] = useState<Comment[]>([]);
  // Tab percakapan untuk staf (fitur 13a): balasan ke customer vs catatan internal.
  const [tab, setTab] = useState<CommentTab>("public");
  // Draf dan lampiran terpisah per tab, supaya catatan internal tidak ikut terkirim ke customer.
  const [drafts, setDrafts] = useState<Record<CommentTab, string>>({ public: EMPTY_BODY, internal: EMPTY_BODY });
  const setDraft = (which: CommentTab, html: string) => setDrafts((d) => ({ ...d, [which]: html }));
  // Lampiran balasan diunggah begitu dipilih (fitur 8 Persentase upload).
  const replyUploads = useUploadQueue();
  const noteUploads = useUploadQueue();
  // Mention rekan (fitur 14): hanya dikirim dari tab Catatan internal.
  const [mentions, setMentions] = useState<MentionUser[]>([]);
  // Sisipkan artikel KB (fitur 21): hanya balasan ke customer dari staf.
  const [kbArticles, setKbArticles] = useState<KbCandidate[]>([]);
  // AI staf (G4 fitur 24/26): tombol draf/ringkasan; balasan dari draf ditandai internal.
  const [ticketAi, setTicketAi] = useState<TicketAiFlags | null>(null);
  const [aiAssisted, setAiAssisted] = useState(false);
  const [slaKey, setSlaKey] = useState(0);
  const [chatError, setChatError] = useState("");
  const [sending, setSending] = useState(false);
  // Setelah pesan terkirim, daftar digulirkan ke pesan terbaru.
  const newestMessage = useRef<HTMLDivElement>(null);
  const scrollAfterSend = useRef(false);

  const [closing, setClosing] = useState(false);
  // Naikkan untuk memuat ulang riwayat setelah tutup / lempar / ganti PIC.
  const [historyKey, setHistoryKey] = useState(0);
  const [closeError, setCloseError] = useState("");

  // Transfer / lempar tiket ke team lain
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferTargets, setTransferTargets] = useState<TransferTarget[]>([]);
  const [loadingTargets, setLoadingTargets] = useState(false);
  const [transferTeamId, setTransferTeamId] = useState<number | "">("");
  const [transferNote, setTransferNote] = useState("");
  const [transferring, setTransferring] = useState(false);
  const [transferError, setTransferError] = useState("");

  // Jam pengerjaan: hanya selama tiket terbuka (can_set_work_hours dari server).
  const [workOpen, setWorkOpen] = useState(false);
  const [workTarget, setWorkTarget] = useState<number | null>(null);

  const closed = useMemo(() => {
    const s = String(ticket?.status ?? "").trim().toLowerCase();
    return s === "closed" || s === "close";
  }, [ticket?.status]);

  const internal = useMemo(() => isInternal(meUser), [meUser]);
  const internalTab = internal && tab === "internal";
  const composerTab: CommentTab = internalTab ? "internal" : "public";
  const chatBody = drafts[composerTab];
  const chatUploads = internalTab ? noteUploads : replyUploads;
  // `comments` urut lama ke baru (dipakai hitungan respons); di layar dibalik.
  const shownComments = useMemo(() => [...visibleComments(comments, tab, internal)].reverse(), [comments, tab, internal]);

  // AI staf: tombol tampil hanya bila fitur + organisasi tiket nyala (G4 §3.1).
  useEffect(() => {
    if (!internal || !ticketId) return;
    let alive = true;
    getTicketAi(Number(ticketId))
      .then((r) => alive && setTicketAi(r))
      .catch(() => alive && setTicketAi(null));
    return () => {
      alive = false;
    };
  }, [internal, ticketId]);

  // Kartu ringkasan (fitur 1): ikut berubah setelah loadTicket()/loadComments().
  const facts = useMemo(() => {
    if (!ticket) return [];
    const now = new Date();
    return ticketFacts(
      {
        status: ticket.status,
        created_at: ticket.created_at,
        creator_name: ticket.creator?.name,
        closed_at: ticket.closed_at,
        closed_by_name: ticket.closed_by_name,
        attachments: ticket.attachments,
        internal:
          ticket.is_internal && ticket.creator?.id
            ? { reporterId: ticket.creator.id, teamName: ticket.team_group?.name ?? null }
            : null,
        work: ticket.work,
      },
      comments,
      internal,
      now,
      (iso) => shortDateTime(iso, now),
    );
  }, [ticket, comments, internal]);
  const canSend = !closed || internal;
  // Peran belum dikenali: tanpa kotak tulis, supaya tidak ada balasan publik yang terkirim tanpa keterangan.
  // Memakai meUser, bukan meLoading: saat "Muat ulang" kotak tulis dan drafnya tetap di layar.
  const canCompose = canSend && !!meUser;
  const busy = sending || closing;

  // Tampilan "Lacak tiket" (redesign §6.5): jalur status besar untuk staf dan customer,
  // panel kanan customer memakai hitungan yang sama.
  const customer = !meLoading && !!meUser && !internal;
  const meFailed = !meLoading && !meUser;
  const trackView = useMemo(() => {
    if (!ticket || (!customer && !internal)) return null;
    const now = new Date();
    const publicReplies = comments.filter((c) => !c.is_internal);
    // Tiket internal: pelapornya juga staf Viriya, jadi balasan pertama = selain pelapor.
    const firstReply = publicReplies.find((c) =>
      ticket.is_internal ? c.user_id !== ticket.creator?.id : isViriyaUser(c.user),
    );
    const stage = ticketStage({
      status: ticket.status,
      closed_at: ticket.closed_at,
      assigned_to: ticket.assignee?.id ?? null,
      has_staff_reply: !!firstReply,
    });
    return {
      stage,
      captions: [
        shortDateTime(ticket.created_at, now),
        ticket.assignee?.name ? `oleh ${ticket.assignee.name}` : stage === "dikerjakan" ? "sedang ditangani" : "belum",
        ticket.closed_at ? shortDateTime(ticket.closed_at, now) : "belum",
      ],
      firstReplyAt: firstReply?.created_at ?? null,
      articles: publicReplies.flatMap((c) => c.articles ?? []),
    };
  }, [ticket, comments, customer, internal]);

  useEffect(() => {
    if (!busy) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [busy]);

  // Menunggu `sending` selesai: selama mengirim, gulir halaman dikunci oleh efek di atas.
  useEffect(() => {
    if (sending || !scrollAfterSend.current) return;
    scrollAfterSend.current = false;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    newestMessage.current?.scrollIntoView?.({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
  }, [sending]);

  async function loadMe() {
    setMeLoading(true);
    try {
      const res = await apiFetch<{ user: MeUser }>("/auth/me");
      setMeUser(res?.user ?? null);
    } catch {
      setMeUser(null);
    } finally {
      setMeLoading(false);
    }
  }

  async function loadTicket() {
    setLoading(true);
    setError("");
    try {
      const json = await apiFetch<{ data: Ticket }>(`/portal/tickets/${ticketId}`);
      setTicket(json?.data ?? null);
      if (!json?.data) throw new Error("Tiket tidak ditemukan.");
      // Lonceng tiket ini terbaca begitu tiketnya dibuka (revisi T14); gagal → abaikan.
      markTicketRead(json.data.id).catch(() => {});
    } catch (e: any) {
      setError(e?.message ?? "Gagal memuat tiket.");
    } finally {
      setLoading(false);
    }
  }

  async function loadComments() {
    if (!ticketId) return;
    setCommentsLoading(true);
    try {
      const json = await apiFetch<{ comments: Comment[] }>(`/tickets/${ticketId}/comments`);
      setComments(oldestFirst(json?.comments ?? []));
    } catch (e: any) {
      console.error(e);
    } finally {
      setCommentsLoading(false);
    }
  }

  async function loadAll() {
    setHistoryKey((k) => k + 1);
    await Promise.all([loadMe(), loadTicket(), loadComments()]);
  }

  useEffect(() => {
    if (!ticketId) return;
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticketId]);

  const meta = useMemo(() => {
    if (!ticket) return [];
    return [
      { label: "Organisasi", value: ticket.organization?.name ?? "-" },
      { label: "Produk", value: ticket.inventory_item?.name ?? ticket.inventory_item_name ?? "-" },
      { label: "PIC", value: ticket.assignee?.name ?? "-" },
      { label: "Prioritas", value: priorityLabel(ticket.priority) },
      { label: "Kategori", value: categoryLabel(ticket.category) },
      { label: "Pelapor", value: ticket.reporter_name ?? ticket.user?.name ?? ticket.creator?.name ?? "-" },
      { label: "Nomor tiket", value: ticket.ticket_number },
      { label: "Status", value: statusLabel(ticket.status) },
      { label: "Kata kunci", value: ticket.tagging_word || "-" },
      { label: "Tanggal diminta", value: fmtDateShort(ticket.requested_resolution_date ?? undefined) },
      { label: "Tanggal perkiraan (PS)", value: fmtDateShort(ticket.expected_date ?? undefined) },
      { label: "Dibuat", value: fmtDate(ticket.created_at) },
    ];
  }, [ticket]);

  const additional = useMemo(() => {
    if (!ticket) return [];
    return [
      { label: "Versi", value: ticket.version ?? "-" },
      { label: "No. build", value: ticket.build_no ?? "-" },
      { label: "No. patch", value: ticket.patch_no ?? "-" },
      { label: "Modul", value: ticket.module ?? "-" },
      { label: "Kode error", value: ticket.error_code ?? "-" },
      { label: "Tingkat keparahan", value: ticket.severity ?? "-" },
      { label: "Proyek", value: ticket.project ?? "-" },
      { label: "Customer", value: ticket.customer ?? "-" },
      {
        label: "Selesai (PS)",
        value: ticket.complete_ps === true ? "Ya" : ticket.complete_ps === false ? "Tidak" : "-",
      },
      { label: "Catatan jadwal (PS)", value: ticket.schedule_comment ?? "-" },
    ];
  }, [ticket]);

  // Kolom staf: baris terisi saja; yang kosong cukup namanya, di dalam lipatan.
  const about = [...meta, ...additional];
  const filledRows = about.filter((m) => ALWAYS_SHOWN.includes(m.label) || !isEmptyValue(m.value));
  const emptyLabels = about.filter((m) => !filledRows.includes(m)).map((m) => m.label);

  /** hold = "Kirim kabar sementara" (sla_hold): hanya untuk balasan publik staf. */
  async function submitChat(hold = false) {
    setChatError("");
    if (!ticketId || busy) return;
    if (!canSend) { setChatError("Tiket ini sudah ditutup."); return; }
    // Kirim hanya setelah semua lampiran selesai terunggah.
    if (!chatUploads.ready) return;

    const text = stripHtmlToText(chatBody);
    const hasImg = hasImageTag(chatBody);
    if (!text && !hasImg && chatUploads.uploadIds.length === 0) {
      setChatError("Pesan wajib diisi (teks, gambar, atau lampiran).");
      return;
    }
    if (sending) return;

    const t0 = Date.now();
    setSending(true);
    await new Promise<void>((r) => requestAnimationFrame(() => r()));

    try {
      const fd = new FormData();
      fd.append("body", chatBody);
      if (internalTab) {
        fd.append("is_internal", "1");
        appendMentions(fd, mentions);
      } else if (internal) {
        if (hold) fd.append("sla_hold", "1");
        appendArticles(fd, kbArticles);
        if (aiAssisted) fd.append("ai_assisted", "1");
      }
      for (const id of chatUploads.uploadIds) fd.append("upload_ids[]", String(id));
      // Lampiran sedang ditautkan: jangan dihapus kalau halaman ditinggal.
      chatUploads.hold(true);
      await apiUpload<Comment>(`/tickets/${ticketId}/comments`, fd);
      chatUploads.clear();
      await loadComments();
      setDraft(composerTab, EMPTY_BODY);
      if (internalTab) setMentions([]);
      else {
        setKbArticles([]);
        setAiAssisted(false);
      }
      setSlaKey((k) => k + 1);
      scrollAfterSend.current = true;
    } catch (e: any) {
      chatUploads.hold(false);
      // Lampiran kedaluwarsa di server: tandai gagal supaya Coba lagi mengunggah ulang.
      chatUploads.markMissing(missingUploadIds(e?.data));
      setChatError(e?.message ?? "Gagal mengirim pesan.");
    } finally {
      const min = 500;
      const elapsed = Date.now() - t0;
      if (elapsed < min) await new Promise((r) => setTimeout(r, min - elapsed));
      setSending(false);
    }
  }

  async function closeTicket() {
    if (!ticketId || busy || closing) return;
    setCloseError("");
    if (!internal) { setCloseError("Anda tidak berhak menutup tiket ini."); return; }
    if (closed) return;
    setClosing(true);
    try {
      await apiFetch<any>(`/tickets/${ticketId}/close`, { method: "PATCH" });
      await loadTicket();
      await loadComments();
      setHistoryKey((k) => k + 1);
    } catch (e: any) {
      setCloseError(e?.message ?? "Gagal menutup tiket.");
    } finally {
      setClosing(false);
    }
  }

  async function openTransfer() {
    if (!ticketId) return;
    setTransferError("");
    setTransferTeamId("");
    setTransferNote("");
    setTransferOpen(true);
    setLoadingTargets(true);
    try {
      const res = await apiFetch<{ data: TransferTarget[] }>(`/portal/transfer-targets/${ticketId}`);
      setTransferTargets(res?.data ?? []);
    } catch (e: any) {
      setTransferTargets([]);
      setTransferError(e?.message ?? "Gagal memuat daftar divisi tujuan.");
    } finally {
      setLoadingTargets(false);
    }
  }

  async function submitTransfer() {
    if (!ticketId || transferring) return;
    setTransferError("");

    if (!transferTeamId) {
      setTransferError("Divisi tujuan wajib dipilih.");
      return;
    }
    if (!transferNote.trim()) {
      setTransferError("Catatan/alasan wajib diisi.");
      return;
    }

    setTransferring(true);
    try {
      await apiFetch(`/portal/tickets/${ticketId}/transfer`, {
        method: "PATCH",
        body: JSON.stringify({
          to_team_group_id: transferTeamId,
          note: transferNote.trim(),
        }),
      });
      setTransferOpen(false);
      await Promise.all([loadTicket(), loadComments()]);
      setHistoryKey((k) => k + 1);
    } catch (e: any) {
      setTransferError(e?.message ?? "Gagal melempar tiket.");
    } finally {
      setTransferring(false);
    }
  }

  function openWorkHours() {
    if (!ticketId) return;
    setWorkTarget(null);
    setWorkOpen(true);
    // Target hanya untuk baris pembanding; gagal dimuat → dialog tetap bisa dipakai.
    getTicketSla(ticketId)
      .then((s) => setWorkTarget(s.target_minutes?.viriya ?? null))
      .catch(() => {});
  }

  function workHoursSaved() {
    setWorkOpen(false);
    setSlaKey((k) => k + 1);
    setHistoryKey((k) => k + 1);
    loadTicket();
  }

  /* ─── Render ─────────────────────────────────────────────────────────── */

  return (
    <>
      {busy && (
        <BusyOverlay
          title={sending ? "Mengirim pesan…" : "Menutup tiket…"}
          subtitle="Mohon tunggu. Jangan klik lagi atau memuat ulang halaman."
        />
      )}

      <div className={cn("mx-auto space-y-5", customer || internal ? "max-w-6xl" : "max-w-4xl", busy && "pointer-events-none select-none")}>

        {/* ── Page header ── (judul + aksi: PDF, lempar, tutup) */}
        <div data-testid="ticket-header" className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-[1_1_420px]">
            {customer && ticket && !loading ? (
              <>
                <nav aria-label="Remah roti" className="text-sm text-[var(--k-muted)]">
                  <Link href="/portal/tickets" className="font-semibold text-[var(--k-petrol)] hover:underline">
                    Tiket saya
                  </Link>{" "}
                  / <span className="font-mono">{ticket.ticket_number}</span>
                </nav>
                <h1 className="mt-2 break-words text-[40px] font-extrabold leading-[1.05] tracking-[-0.035em] text-[var(--k-ink)] [text-wrap:balance]">
                  {ticket.subject}
                </h1>
              </>
            ) : loading ? (
              <div className="space-y-2">
                <div className="h-7 w-52 animate-pulse rounded-lg bg-slate-200" />
                <div className="h-4 w-36 animate-pulse rounded bg-slate-100" />
              </div>
            ) : ticket ? (
              <>
                {/* Subjek tiket jadi judul (fitur 1, usulan A); status di lencana bawahnya. */}
                <h1 className="break-words text-[40px] font-extrabold leading-[1.05] tracking-[-0.035em] text-[var(--k-ink)] [text-wrap:balance]">{ticket.subject}</h1>
                <div className="mt-3 flex flex-wrap items-center gap-2.5 text-sm text-[var(--k-muted)]">
                  <span className="font-mono">{ticket.ticket_number}</span>
                  <StatusBadge status={ticket.status} />
                </div>
                {ticket.is_internal && (
                  <div className="mt-3">
                    <InternalTicketNotice teamName={ticket.team_group?.name ?? null} />
                  </div>
                )}
              </>
            ) : null}
            {meFailed && (
              <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                <span>Akun tidak bisa dimuat. Muat ulang halaman ini.</span>
                <button type="button" onClick={loadAll} disabled={busy || loading || commentsLoading} className={HEADER_BTN}>
                  <RotateCcw className="size-4" />
                  Muat ulang
                </button>
              </div>
            )}
          </div>

          <div data-testid="ticket-actions" className="flex min-w-0 max-w-full flex-wrap items-start gap-2 sm:justify-end">
            {/* Export PDF (fitur 6): superadmin & staf Viriya saja */}
            {!meLoading && internal && ticket && (
              <TicketPdfButton
                ticketId={ticket.id}
                ticketNumber={ticket.ticket_number}
                disabled={busy}
              />
            )}

            {/* Saat akun gagal dimuat, tombol ini pindah ke pesannya. */}
            {!meFailed && (
              <button
                type="button"
                onClick={loadAll}
                disabled={busy || loading || commentsLoading}
                className={HEADER_BTN}
              >
                <RotateCcw className="size-4" />
                Muat ulang
              </button>
            )}

            {!loading && ticket?.can_transfer && !closed && (
              <button
                type="button"
                onClick={openTransfer}
                disabled={busy || transferring}
                className={HEADER_BTN}
              >
                <Share2 className="size-4" />
                Lempar ke Divisi Lain
              </button>
            )}

            {!customer && <button
              type="button"
              onClick={() => router.push(ticket?.is_internal ? "/portal/internal-tickets" : "/portal/tickets")}
              disabled={busy}
              className={HEADER_BTN}
            >
              <ArrowLeft className="size-4" />
              Kembali
            </button>}

            {!loading && internal && !closed && ticket?.can_set_work_hours && (
              <button type="button" onClick={openWorkHours} disabled={busy} className={HEADER_BTN}>
                <Timer className="size-4" />
                {ticket.work ? "Ubah jam pengerjaan" : "Isi jam pengerjaan"}
              </button>
            )}

            {/* Tutup hanya PIC / Team Lead divisi / superadmin (can_close dari server). */}
            {!meLoading && internal && !closed && ticket?.can_close && (
              <button
                type="button"
                onClick={closeTicket}
                disabled={busy || closing}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-[10px] bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
              >
                {closing ? "Menutup…" : "Tutup tiket"}
              </button>
            )}
          </div>
        </div>

        {/* Jalur status besar; staf juga mendapat ringkasan tiket (fitur 1) */}
        {!loading && ticket && (trackView || internal) && (
          <div data-testid="ticket-summary" className={cn(SURFACE, "space-y-5 p-5")}>
          {trackView && (
          <TicketTrack
            stage={trackView.stage}
            tone={ticket.is_internal ? "violet" : "petrol"}
            size="lg"
            captions={trackView.captions}
            className="mx-auto max-w-3xl"
          />
          )}
          {internal && <TicketFacts facts={facts} />}
          </div>
        )}

        {/* Alerts */}
        {(error || closeError) && (
          <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <XCircle className="mt-0.5 size-4 shrink-0" />
            <span>{error || closeError}</span>
          </div>
        )}

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
            Memuat tiket…
          </div>
        ) : !ticket ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
            Tiket tidak ditemukan.
          </div>
        ) : (
          // Customer: isi + "Tentang tiket ini"; staf: isi + kolom kanan Penugasan → SLA → Tentang tiket ini → Riwayat.
          <div
            className={cn(
              "grid gap-6",
              customer && "lg:grid-cols-[minmax(0,1fr)_280px]",
              internal && "lg:grid-cols-[minmax(0,1fr)_340px]",
            )}
          >
          <div className="min-w-0 space-y-5">
            {/* Ringkasan AI (G4 fitur 26): staf, hanya saat diklik; di atas percakapan. */}
            {internal && ticketAi?.summary && (
              <TicketAiSummaryCard ticketId={ticket.id} initial={ticketAi.latest_summary} refreshKey={slaKey} />
            )}

            {/* ── SEBELUM TIKET DIBUAT (staf, Asisten AI G4 fitur 23) ── */}
            {internal && <PreTicketConversation ticketId={ticket.id} />}

            {/* ── ISSUE DETAILS ── */}
            <SectionCard
              icon={<FileText className="size-4" />}
              iconBg="bg-green-100"
              iconColor="text-green-600"
              title="Uraian masalah"
            >
              <div className="min-h-[120px] rounded-xl border border-slate-200 bg-white p-4">
                <div
                  className={PROSE}
                  dangerouslySetInnerHTML={{
                    __html: ticket.description_html || "<p class='text-slate-500 italic'>Tidak ada deskripsi.</p>",
                  }}
                />
              </div>
            </SectionCard>

            {/* ── ATTACHMENTS ── */}
            <SectionCard
              icon={<Paperclip className="size-4" />}
              iconBg="bg-blue-100"
              iconColor="text-blue-600"
              title="Lampiran"
            >
              {ticket.attachments?.length ? (
                <div className="space-y-2">
                  {ticket.attachments.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <FileText className="size-5 shrink-0 text-slate-400" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900">{a.original_name}</p>
                          <p className="text-xs text-slate-600">{fmtBytes(a.size)}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => downloadWithAuth(a.download_url, a.original_name)}
                        className="ml-4 inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                      >
                        <Download className="size-3.5" />
                        Unduh
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-600">Tidak ada lampiran.</p>
              )}
            </SectionCard>

            {/* ── CONVERSATION ── */}
            <SectionCard
              icon={<MessageSquare className="size-4" />}
              iconBg="bg-teal-100"
              iconColor="text-teal-600"
              title="Percakapan"
              subtitle={conversationSubtitle(comments, internal)}
            >
              <div className="space-y-5">
                {internal && (
                  <ConversationTabs
                    tab={tab}
                    onChange={(t) => {
                      setTab(t);
                      setChatError("");
                    }}
                    internalCount={countInternal(comments)}
                    publicLabel={ticket.is_internal ? "Percakapan tim" : undefined}
                  />
                )}
                {internalTab && (
                  <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                    <p>Hanya terlihat oleh staf Viriya. Customer tidak melihat dan tidak menerima email catatan ini. Rekan yang disebut mendapat email dan tiketnya muncul di Tiket Saya.</p>
                    {ticketId && <MentionPicker ticketId={ticketId} selected={mentions} onChange={setMentions} />}
                  </div>
                )}

                {/* Tiket tertutup untuk customer: pemberitahuan di tempat kotak tulis. */}
                {!canSend && (
                  <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                    <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
                    <span>Tiket ini sudah ditutup. Percakapan masih bisa dibaca, tetapi pesan baru tidak bisa dikirim.</span>
                  </div>
                )}

                {/* Composer */}
                {canCompose && <div className="space-y-3">
                  {/* Draf AI (G4 fitur 24): hanya balasan publik staf; tidak pernah terkirim sendiri.
                      Tiket yang sudah ditutup tidak diberi draf (API menolaknya dengan 422). */}
                  {internal && !internalTab && canSend && !closed && ticketAi?.draft && ticketId && (
                    <TicketAiDraft
                      ticketId={Number(ticketId)}
                      onUse={(html) => {
                        setDraft("public", html);
                        setAiAssisted(true);
                      }}
                      onDiscard={() => setAiAssisted(false)}
                    />
                  )}

                  {/* Keterangan mode: siapa yang akan membaca tulisan ini. */}
                  {internalTab ? (
                    <p className="rounded-lg bg-[var(--k-marigold-2)] px-3 py-2 text-sm font-semibold text-[#7a4a06]">
                      Catatan internal, tidak terlihat customer
                    </p>
                  ) : (
                    <p className="text-sm font-semibold text-[var(--k-ink)]">
                      {!internal ? "Balasan Anda" : ticket.is_internal ? "Balasan untuk tim" : "Balasan untuk customer"}
                    </p>
                  )}

                  <div
                    className={cn(
                      "overflow-hidden rounded-xl border border-slate-200 bg-white",
                      internalTab && "border-amber-300 bg-amber-50/40",
                      !canSend && "pointer-events-none opacity-60"
                    )}
                  >
                    <RichTextEditor
                      // Editor baru per tab: riwayat Urungkan dan gambar yang masih diproses tidak pindah tab.
                      key={composerTab}
                      compact
                      value={chatBody}
                      onChange={(html) => setDraft(composerTab, html)}
                      // Mention dengan mengetik "@" (fitur 14): hanya di tab Catatan internal.
                      mention={
                        internalTab && ticketId
                          ? {
                              load: () => getMentionCandidates(ticketId),
                              exclude: mentions,
                              onPick: (u) =>
                                setMentions((list) => (list.some((m) => m.id === u.id) || list.length >= MAX_MENTIONS ? list : [...list, u])),
                            }
                          : undefined
                      }
                    />
                  </div>

                  {internal && !internalTab && ticketId && (
                    <KbInsertPicker ticketId={ticketId} selected={kbArticles} onChange={setKbArticles} />
                  )}

                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex-1">
                      <AttachmentPicker queue={chatUploads} disabled={busy || !canSend} />
                    </div>
                    {/* Pengganti centang "Masih kami kerjakan": PIC/TL memilih jawaban atau kabar sementara. */}
                    <ReplySendButtons
                      mode={replyMode({
                        staff: internal,
                        noteTab: internalTab,
                        internalTicket: !!ticket?.is_internal,
                        countsAsHold: !!ticket?.reply_counts_as_hold,
                      })}
                      picName={ticket?.assignee?.name}
                      busyLabel={sending ? "Mengirim…" : chatUploads.pending > 0 ? "Menunggu lampiran…" : null}
                      disabled={
                        busy ||
                        !canSend ||
                        sending ||
                        !chatUploads.ready ||
                        (stripHtmlToText(chatBody).length === 0 &&
                          !hasImageTag(chatBody) &&
                          chatUploads.uploadIds.length === 0)
                      }
                      onSend={submitChat}
                    />
                  </div>

                  {chatError && (
                    <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                      <XCircle className="mt-0.5 size-4 shrink-0" />
                      <span>{chatError}</span>
                    </div>
                  )}
                </div>}

                {/* Daftar pesan: terbaru paling atas, tepat di bawah kotak tulis. */}
                <div className="space-y-4 border-t border-[var(--k-line)] pt-5">
                  {shownComments.length > 1 && (
                    <p className="text-[13px] text-[var(--k-muted)]">Pesan terbaru di atas</p>
                  )}
                  {commentsLoading && comments.length === 0 ? (
                    <div className="py-4 text-center text-sm text-slate-600">Memuat percakapan…</div>
                  ) : shownComments.length === 0 ? (
                    <div className="py-4 text-center text-sm text-slate-600">
                      {internalTab ? "Belum ada catatan internal." : "Belum ada percakapan."}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {shownComments.map((c, i) => {
                        const viriya = isViriyaUser(c.user);
                        // Tiket internal: tanda pelapor ↔ tim tujuan (RND), bukan "VIRIYA" untuk keduanya.
                        const side = ticket.is_internal
                          ? internalCommentBadge(c.user_id, ticket.creator?.id, ticket.team_group?.name, ticket.reporter_team)
                          : null;
                        const avatarBg = side ? (side.side === "team" ? "bg-violet-500" : "bg-sky-500") : viriya ? "bg-teal-500" : "bg-indigo-500";
                        const roleLabel = side
                          ? side.label
                          : viriya
                            ? "VIRIYA"
                            : c.user?.organization?.trim() || "CUSTOMER";
                        const roleCls = side
                          ? side.side === "team"
                            ? "bg-violet-50 text-violet-700 border border-violet-200"
                            : "bg-sky-50 text-sky-700 border border-sky-200"
                          : viriya
                            ? "bg-teal-50 text-teal-600 border border-teal-200"
                            : "bg-indigo-50 text-indigo-600 border border-indigo-200";
                        const bubbleBg = side ? (side.side === "team" ? "bg-violet-50/30" : "bg-sky-50/30") : viriya ? "bg-teal-50/40" : "bg-indigo-50/30";

                        return (
                          <div
                            key={c.id}
                            ref={i === 0 ? newestMessage : undefined}
                            className="flex scroll-mt-20 gap-3"
                          >
                            {/* Avatar */}
                            <div
                              className={cn(
                                "flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white",
                                avatarBg
                              )}
                            >
                              {nameInitials(c.user?.name)}
                            </div>

                            {/* Bubble */}
                            <div
                              className={cn(
                                "flex-1 overflow-hidden rounded-2xl border border-slate-200 p-4",
                                bubbleBg
                              )}
                            >
                              {/* Bubble header */}
                              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <span className="text-sm font-bold text-slate-900">
                                    {c.user?.name ?? "Pengguna"}
                                  </span>
                                  <span
                                    className={cn(
                                      "rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide",
                                      roleCls
                                    )}
                                  >
                                    {roleLabel}
                                  </span>
                                  {c.is_internal && (
                                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-600">
                                      Internal
                                    </span>
                                  )}
                                </div>
                                <span className="text-xs text-slate-600">
                                  {fmtDate(c.created_at)}
                                </span>
                              </div>

                              {/* Mention (fitur 14): "@Nama" di teks ditandai; baris "Menyebut" hanya untuk yang tidak tertulis. */}
                              {c.mentions && mentionsNotInBody(c.body || "", c.mentions).length > 0 && (
                                <p className="mb-2 text-xs font-medium text-amber-700">
                                  Menyebut: {mentionLine(mentionsNotInBody(c.body || "", c.mentions))}
                                </p>
                              )}

                              {/* Message body */}
                              <div
                                className={cn(PROSE, "[&_.kos-mention]:rounded [&_.kos-mention]:bg-amber-100 [&_.kos-mention]:px-1 [&_.kos-mention]:font-semibold [&_.kos-mention]:text-amber-800")}
                                dangerouslySetInnerHTML={{ __html: highlightMentions(c.body || "<p></p>", c.mentions ?? []) }}
                              />

                              {/* Artikel KB yang disisipkan (fitur 21) */}
                              {c.articles && c.articles.length > 0 && (
                                <div className="mt-3 space-y-2">
                                  {c.articles.map((a) => (
                                    <KbArticleCard key={a.id} article={a} organizationId={ticket?.organization_id} />
                                  ))}
                                </div>
                              )}

                              {/* Comment attachments */}
                              {c.attachments?.length > 0 && (
                                <div className="mt-4 space-y-2">
                                  {c.attachments.map((a) => {
                                    const isImg = (a.mime_type || "").toLowerCase().startsWith("image/");
                                    return (
                                      <div
                                        key={a.id}
                                        className="rounded-xl border border-slate-200 bg-white p-3"
                                      >
                                        <div className="flex items-center justify-between gap-3">
                                          <div className="flex items-center gap-2.5 min-w-0">
                                            <FileText className="size-5 shrink-0 text-slate-400" />
                                            <div className="min-w-0">
                                              <p className="truncate text-sm font-medium text-slate-900">
                                                {a.original_name}
                                              </p>
                                              <p className="text-xs text-slate-600">{fmtBytes(a.size)}</p>
                                            </div>
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() => downloadWithAuth(a.download_url, a.original_name)}
                                            className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                                          >
                                            <Download className="size-3.5" />
                                            Unduh
                                          </button>
                                        </div>
                                        {isImg && (
                                          <img
                                            src={a.download_url}
                                            alt={a.original_name}
                                            className="mt-3 max-h-60 w-full rounded-lg border object-contain"
                                            loading="lazy"
                                          />
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </SectionCard>
          </div>
            {internal && (
              <aside data-testid="staff-aside" className="min-w-0 space-y-5">
                {/* ── PENUGASAN (staf Viriya) ── */}
                {internal && ticket.assignment && (
                  <TicketAssignmentCard
                    ticketId={ticket.id}
                    assignment={ticket.assignment}
                    canChangePic={!!ticket.can_change_pic}
                    onChanged={() => {
                      setHistoryKey((k) => k + 1);
                      loadTicket();
                    }}
                  />
                )}

                {/* ── SLA DUA ARAH (staf Viriya, fitur 18); tiket internal tanpa SLA customer ── */}
                {internal && !ticket.is_internal && (
                  <SectionCard icon={<Timer className="size-4" />} iconBg="bg-indigo-100" iconColor="text-indigo-600" title="SLA tiket ini">
                    <TicketSlaCard ticketId={ticket.id} refreshKey={slaKey + historyKey} work={ticket.work} />
                  </SectionCard>
                )}

                {/* ── TENTANG TIKET INI ── (dulu kartu "Informasi dasar" dan "Informasi tambahan") */}
                <SectionCard
                  icon={<ClipboardList className="size-4" />}
                  iconBg="bg-teal-100"
                  iconColor="text-teal-600"
                  title="Tentang tiket ini"
                >
                  <dl className="text-sm">
                    {filledRows.map((m) => (
                      <InfoRow key={m.label} label={m.label} value={m.value} />
                    ))}
                  </dl>
                  {emptyLabels.length > 0 && (
                    <details className="mt-2 text-sm text-[var(--k-muted)]">
                      <summary className="min-h-11 cursor-pointer py-3 font-semibold">{emptyLabels.length} isian belum diisi</summary>
                      <p className="pb-1 leading-relaxed">{emptyLabels.join(", ")}</p>
                    </details>
                  )}
                </SectionCard>

                <TicketHistory ticketId={ticket.id} refreshKey={historyKey} />
              </aside>
            )}
            {customer && trackView && (
              <CustomerTicketAside
                productName={ticket.inventory_item?.name ?? ticket.inventory_item_name ?? null}
                projectName={ticket.project_info?.name ?? null}
                handlerName={ticket.assignee?.name ?? null}
                priority={ticket.priority ?? null}
                createdAt={ticket.created_at}
                firstReplyAt={trackView.firstReplyAt}
                articles={trackView.articles}
                history={<TicketHistory ticketId={ticket.id} refreshKey={historyKey} />}
              />
            )}
          </div>
        )}
      </div>

      {/* Dialog transfer / lempar tiket */}
      <Dialog open={transferOpen} onOpenChange={(o) => !transferring && setTransferOpen(o)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Lempar Tiket ke Divisi Lain</DialogTitle>
            <DialogDescription>
              PIC dipilih otomatis di divisi tujuan (tiket aktif paling sedikit). Email dikirim ke PIC baru. Pemindahan dan alasannya masuk ke riwayat tiket.
            </DialogDescription>
          </DialogHeader>

          {loadingTargets ? (
            <div className="flex items-center gap-2 py-6 text-sm text-slate-600">
              <Loader2 className="size-4 animate-spin" /> Memuat daftar divisi…
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <label htmlFor="transfer-team" className="mb-1.5 block text-sm font-semibold text-slate-700">
                  Divisi tujuan <span className="text-red-500">*</span>
                </label>
                {transferTargets.length === 0 ? (
                  <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-600">
                    Tidak ada divisi tujuan yang tersedia.
                  </p>
                ) : (
                  <select
                    id="transfer-team"
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                    value={transferTeamId}
                    onChange={(e) => setTransferTeamId(e.target.value ? Number(e.target.value) : "")}
                  >
                    <option value="">— Pilih divisi —</option>
                    {transferTargets.map((t) => (
                      <option key={t.id} value={t.id} disabled={!t.has_lead}>
                        {t.name}
                        {t.has_lead ? "" : " (tanpa Team Lead)"}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label htmlFor="transfer-note" className="mb-1.5 block text-sm font-semibold text-slate-700">
                  Catatan / Alasan <span className="text-red-500">*</span>
                </label>
                <textarea
                  id="transfer-note"
                  className="min-h-[90px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                  value={transferNote}
                  onChange={(e) => setTransferNote(e.target.value)}
                  placeholder="Jelaskan alasan tiket dilempar ke divisi ini…"
                  maxLength={1000}
                />
              </div>

              {transferError && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                  <XCircle className="mt-0.5 size-4 shrink-0" />
                  <span>{transferError}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setTransferOpen(false)}
                  disabled={transferring}
                  className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-60"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={submitTransfer}
                  disabled={transferring || !transferTeamId || !transferNote.trim()}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 disabled:opacity-60"
                >
                  {transferring ? (
                    <>
                      <Loader2 className="size-4 animate-spin" /> Memproses…
                    </>
                  ) : (
                    <>
                      <Share2 className="size-4" /> Lempar Tiket
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {internal && ticket && (
        <WorkHoursDialog
          open={workOpen}
          ticketId={ticket.id}
          initial={ticket.work ?? null}
          targetMinutes={workTarget}
          onClose={() => setWorkOpen(false)}
          onSaved={workHoursSaved}
        />
      )}
    </>
  );
}
