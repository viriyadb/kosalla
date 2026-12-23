import { apiFetch } from "@/lib/api";

/** Tiket Internal: staf Viriya melaporkan bug produk Viriya ke tim tujuan (RND). */

export type InternalOptions = {
  target_team: { id: number; name: string } | null;
  products: { id: number; name: string }[];
  /** Anggota tim tujuan (RND): buka tab "Ditugaskan ke saya" lebih dulu. */
  is_target_member?: boolean;
};

export type InternalScope = "assigned" | "mine" | "division";

export type InternalTicketRow = {
  id: number;
  ticket_number: string;
  subject: string;
  product_name: string | null;
  assignee_name: string | null;
  reporter_name: string | null;
  /** Divisi aktif pelapor ("Pelapor · <divisi>"); null = tanpa divisi aktif. */
  reporter_team?: string | null;
  status: string;
  priority: string;
  updated_at: string;
};

export type InternalTicketInput = {
  master_product_id: number;
  subject: string;
  description_html: string;
  priority: "low" | "normal" | "high";
  upload_ids?: number[];
};

export const TARGET_MISSING_TEXT = "Tim tujuan tiket internal belum diatur Admin.";

export function getInternalOptions(): Promise<InternalOptions> {
  return apiFetch<InternalOptions>("/portal/internal-tickets/options");
}

export type InternalTicketPage = {
  data: InternalTicketRow[];
  current_page: number;
  last_page: number;
  /** Jumlah semua tiket di scope ini, bukan hanya halaman ini. */
  total: number;
};

/** Daftar per halaman (20 baris dari server). */
export async function listInternalTickets(scope: InternalScope, page = 1): Promise<InternalTicketPage> {
  const res = await apiFetch<Partial<InternalTicketPage>>(`/portal/internal-tickets?scope=${scope}&page=${page}`);
  const data = res?.data ?? [];
  return {
    data,
    current_page: res?.current_page ?? 1,
    last_page: res?.last_page ?? 1,
    total: res?.total ?? data.length,
  };
}

export function createInternalTicket(input: InternalTicketInput): Promise<{ id: number; ticket_number: string }> {
  return apiFetch("/portal/internal-tickets", { method: "POST", body: JSON.stringify(input) });
}

/** Deskripsi dari textarea → HTML aman (karakter HTML diloloskan, baris → <br>). */
export function textToHtml(text: string): string {
  const esc = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  return `<p>${esc.replace(/\r?\n/g, "<br>")}</p>`;
}

/** Tanda di balasan tiket internal: pembuat tiket = pelapor, lainnya = tim tujuan (RND). */
export function internalCommentBadge(
  userId: number,
  reporterId: number | null | undefined,
  teamName: string | null | undefined,
  reporterTeam?: string | null,
): { side: "reporter" | "team"; label: string } {
  return userId === reporterId
    ? { side: "reporter", label: reporterTeam ? `Pelapor · ${reporterTeam}` : "Pelapor" }
    : { side: "team", label: teamName ?? "Tim tujuan" };
}
