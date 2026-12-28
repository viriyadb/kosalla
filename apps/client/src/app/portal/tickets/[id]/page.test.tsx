import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, within, fireEvent, waitFor } from "@testing-library/react";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router, useParams: () => ({ id: "5" }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const api = vi.hoisted(() => ({
  me: { id: 2, master_role_id: 2, name: "Andi Engineer" } as Record<string, unknown>,
  status: "open",
  aiDraft: false,
  /** Kunci tambahan di jawaban detail tiket (jam pengerjaan). */
  extra: {} as Record<string, unknown>,
  calls: [] as string[],
  slaFails: false,
}));
const ticket = {
  id: 5,
  organization_id: 1,
  ticket_number: "TCK-5",
  subject: "Koneksi putus",
  status: "open",
  created_at: "2026-12-18T01:00:00Z",
  closed_at: null,
  description_html: "<p>Tidak bisa login</p>",
  priority: "high",
  inventory_item: { id: 3, name: "Oracle DB" },
  assignee: { id: 2, name: "Andi Engineer" },
  creator: { id: 9, name: "Budi" },
  attachments: [],
  assignment: { team: { id: 1, name: "Tim DB" } },
  can_close: true,
  project_info: { id: 4, name: "Gudang Tahap 2" },
};
vi.mock("@/lib/api", () => ({
  apiFetch: (path: string, options?: { method?: string }) => {
    api.calls.push(`${options?.method ?? "GET"} ${path}`);
    if (path === "/auth/me") return Promise.resolve({ user: api.me });
    if (path === "/portal/tickets/5") return Promise.resolve({ data: { ...ticket, status: api.status, ...api.extra } });
    if (path === "/tickets/5/comments") return Promise.resolve({ comments: [] });
    if (path === "/tickets/5/work-hours") return Promise.resolve({ ok: true, data: { work: api.extra.work } });
    if (path === "/portal/tickets/5/sla") {
      return api.slaFails
        ? Promise.reject(new Error("gagal"))
        : Promise.resolve({ data: { turns: [], targets: { viriya: "4 jam kerja", customer: "3 hari kerja" }, target_minutes: { viriya: 240, customer: 1620 } } });
    }
    return Promise.resolve({});
  },
  apiUpload: vi.fn(),
  downloadWithAuth: vi.fn(),
}));
vi.mock("@/lib/inbox", () => ({ markTicketRead: () => Promise.resolve(0) }));
vi.mock("@/lib/ticket-ai", () => ({
  getTicketAi: () => Promise.resolve({ summary: true, draft: api.aiDraft, latest_summary: null }),
}));
vi.mock("@/hooks/useUploadQueue", () => ({
  useUploadQueue: () => ({ ready: true, pending: 0, uploadIds: [], hold: vi.fn(), clear: vi.fn(), markMissing: vi.fn() }),
}));
vi.mock("@/components/portal/RichTextEditor", () => ({
  default: ({ compact }: { compact?: boolean }) => <textarea aria-label="Balasan" data-compact={String(!!compact)} />,
}));
vi.mock("@/components/portal/AttachmentPicker", () => ({ default: () => null }));
vi.mock("@/components/portal/TicketPdfButton", () => ({ TicketPdfButton: () => <button type="button">Unduh PDF</button> }));
vi.mock("@/components/portal/TicketAssignmentCard", () => ({ default: () => <h3>Penugasan</h3> }));
vi.mock("@/components/portal/TicketSlaCard", () => ({
  default: ({ refreshKey, work }: { refreshKey: number; work?: { minutes: number } | null }) => (
    <p data-testid="sla" data-key={refreshKey} data-work={work?.minutes ?? ""}>
      giliran
    </p>
  ),
}));
vi.mock("@/components/portal/TicketHistory", () => ({
  default: ({ refreshKey }: { refreshKey: number }) => (
    <h3 data-testid="riwayat" data-key={refreshKey}>
      Riwayat
    </h3>
  ),
}));
vi.mock("@/components/ticket-ai/TicketAiSummaryCard", () => ({ default: () => <h3>Ringkasan AI</h3> }));
vi.mock("@/components/ticket-ai/TicketAiDraft", () => ({ default: () => <div data-testid="draf-ai" /> }));
vi.mock("@/components/assistant/PreTicketConversation", () => ({ default: () => null }));
vi.mock("@/components/portal/KbInsertPicker", () => ({ default: () => null }));
vi.mock("@/components/portal/MentionPicker", () => ({ default: () => null }));
vi.mock("@/components/portal/ReplySendButtons", () => ({ default: () => <button type="button">Kirim</button> }));

import TicketDetailPage from "./page";

beforeEach(() => {
  api.me = { id: 2, master_role_id: 2, name: "Andi Engineer" };
  api.status = "open";
  api.aiDraft = false;
  api.extra = {};
  api.calls = [];
  api.slaFails = false;
});
afterEach(() => cleanup());

const before = (a: HTMLElement, b: HTMLElement) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe("/portal/tickets/[id] staf", () => {
  it("kolom kanan Penugasan → SLA → Riwayat; ringkasan AI di atas percakapan; aksi di samping judul", async () => {
    render(<TicketDetailPage />);

    const aside = await screen.findByTestId("staff-aside");
    const headings = within(aside)
      .getAllByRole("heading")
      .map((h) => h.textContent);
    expect(headings).toEqual(["Penugasan", "SLA tiket ini", "Riwayat"]);

    const summary = await screen.findByRole("heading", { name: "Ringkasan AI" });
    expect(before(summary, screen.getByRole("heading", { name: "Percakapan" }))).toBe(true);

    const header = screen.getByTestId("ticket-header");
    expect(within(header).getByRole("heading", { name: "Koneksi putus" })).toBeTruthy();
    expect(within(header).getByRole("button", { name: "Unduh PDF" })).toBeTruthy();
    expect(within(header).getByRole("button", { name: "Tutup tiket" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Tentang tiket ini" })).toBeNull();
  });
  it("label berbahasa Indonesia: tombol, judul kartu, status, dan nama isian", async () => {
    render(<TicketDetailPage />);
    const header = await screen.findByTestId("ticket-header");
    await within(header).findByRole("button", { name: "Tutup tiket" });

    for (const name of ["Muat ulang", "Kembali"]) expect(within(header).getByRole("button", { name })).toBeTruthy();
    expect(within(header).getByText("Terbuka")).toBeTruthy();
    for (const name of ["Uraian masalah", "Lampiran", "Informasi dasar", "Informasi tambahan"]) {
      expect(screen.getByRole("heading", { name })).toBeTruthy();
    }
    for (const label of ["Nomor tiket", "Prioritas", "Kategori", "Pelapor", "Organisasi", "Dibuat", "Versi", "Kode error"]) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
    expect(document.body.textContent).not.toMatch(/Close Ticket|Refresh|Back|Issue Details|Attachments|Basic Information|Additional Information|Not specified|Ticket Number/);
  });

  it("baris tombol di kepala boleh menyusut dan turun baris, supaya tidak melebar di layar HP", async () => {
    render(<TicketDetailPage />);
    const actions = await screen.findByTestId("ticket-actions");

    expect(actions.className).toMatch(/\bflex-wrap\b/);
    expect(actions.className).toMatch(/\bmin-w-0\b/);
    expect(actions.className).not.toMatch(/\bshrink-0\b/);
  });
});

describe("/portal/tickets/[id] kotak balasan", () => {
  it("memakai editor ringkas", async () => {
    render(<TicketDetailPage />);
    expect((await screen.findByLabelText("Balasan")).dataset.compact).toBe("true");
  });
});

describe("/portal/tickets/[id] status tertutup dan keterbacaan", () => {
  it("tiket tertutup: satu lencana Ditutup berwarna netral, bukan tombol", async () => {
    api.status = "closed";
    render(<TicketDetailPage />);

    const header = await screen.findByTestId("ticket-header");
    const badges = await within(header).findAllByText("Ditutup");
    expect(badges).toHaveLength(1);
    expect(badges[0].tagName).toBe("SPAN");
    expect(badges[0].className).toContain("bg-slate-100");
    expect(badges[0].className).not.toMatch(/red/);
    expect(screen.queryByRole("button", { name: /Ditutup|Tutup tiket/ })).toBeNull();
  });

  it("tiket terbuka: tombol Tutup tiket, tanpa lencana", async () => {
    render(<TicketDetailPage />);

    const actions = await screen.findByTestId("ticket-actions");
    expect(await within(actions).findByRole("button", { name: "Tutup tiket" })).toBeTruthy();
    expect(within(actions).queryByText("Ditutup")).toBeNull();
  });

  it("isian kosong dan label kartu terbaca jelas", async () => {
    render(<TicketDetailPage />);

    const empty = (await screen.findAllByText("Belum diisi"))[0];
    expect(empty.className).toContain("text-slate-500");
    expect(empty.className).not.toContain("text-slate-300");
    const label = screen.getByText("Nomor tiket");
    expect(label.className).toContain("text-xs");
    expect(label.className).toContain("text-slate-600");
    expect(label.className).not.toMatch(/uppercase|tracking-widest/);
  });
});

describe("/portal/tickets/[id] Draf AI", () => {
  it("tiket terbuka: staf dengan fitur draf melihat Draf AI", async () => {
    api.aiDraft = true;
    render(<TicketDetailPage />);

    expect(await screen.findByTestId("draf-ai")).toBeTruthy();
  });

  it("tiket ditutup: Draf AI disembunyikan (API juga menolaknya), balasan manual staf tetap ada", async () => {
    api.aiDraft = true;
    api.status = "closed";
    render(<TicketDetailPage />);

    const header = await screen.findByTestId("ticket-header");
    await within(header).findAllByText("Ditutup");
    await screen.findByRole("heading", { name: "Ringkasan AI" });
    expect(screen.queryByTestId("draf-ai")).toBeNull();
    expect(screen.getByRole("button", { name: "Kirim" })).toBeTruthy();
  });
});

describe("/portal/tickets/[id] customer", () => {
  it("jalur status besar + Tentang tiket ini, tanpa kolom staf", async () => {
    api.me = { id: 9, master_role_id: 3, name: "Budi" };
    render(<TicketDetailPage />);

    expect(await screen.findByRole("heading", { name: "Tentang tiket ini" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Status: Dikerjakan" })).toBeTruthy();
    expect(screen.getByText("Gudang Tahap 2")).toBeTruthy();
    expect(screen.queryByTestId("staff-aside")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Penugasan" })).toBeNull();
    expect(document.body.textContent).not.toMatch(/SLA/);
  });
});

describe("/portal/tickets/[id] jam pengerjaan", () => {
  const work = { minutes: 210, date: "2026-12-26", note: null, by_name: "Andi Engineer", at: "2026-12-28T03:00:00Z" };
  const key = (id: string) => Number(screen.getByTestId(id).dataset.key);

  it("tiket terbuka: isi lewat dialog, lalu tiket, kartu SLA, dan riwayat dimuat ulang", async () => {
    api.extra = { work: null, can_set_work_hours: true };
    render(<TicketDetailPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Isi jam pengerjaan" }));
    const dialog = await screen.findByRole("dialog", { name: "Jam pengerjaan" });
    fireEvent.click(within(dialog).getByRole("button", { name: "3 jam" }));
    expect(await within(dialog).findByText("3 jam dari target 4 jam")).toBeTruthy();

    const sla = key("sla");
    const history = key("riwayat");
    api.calls = [];
    api.extra = { work, can_set_work_hours: true };
    fireEvent.click(within(dialog).getByRole("button", { name: "Simpan jam pengerjaan" }));

    expect(await screen.findByText(/Jam pengerjaan: 3 jam 30 menit, dipakai setelah tiket ditutup\./)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Ubah" })).toBeTruthy();
    expect(api.calls).toContain("PUT /tickets/5/work-hours");
    expect(api.calls).toContain("GET /portal/tickets/5");
    expect(key("sla")).toBeGreaterThan(sla);
    expect(key("riwayat")).toBeGreaterThan(history);
    expect(screen.getByTestId("sla").dataset.work).toBe("210");
  });

  it("target gagal dimuat: dialog tetap bisa dipakai tanpa pembanding", async () => {
    api.extra = { work: null, can_set_work_hours: true };
    api.slaFails = true;
    render(<TicketDetailPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Isi jam pengerjaan" }));
    const dialog = await screen.findByRole("dialog", { name: "Jam pengerjaan" });
    fireEvent.click(within(dialog).getByRole("button", { name: "3 jam" }));
    await waitFor(() => expect(api.calls).toContain("GET /portal/tickets/5/sla"));
    expect(within(dialog).queryByText(/dari target/)).toBeNull();
    expect((within(dialog).getByRole("button", { name: "Simpan jam pengerjaan" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("tiket tertutup: hanya menampilkan, tanpa tombol", async () => {
    api.status = "closed";
    api.extra = { closed_at: "2026-12-18T01:07:00Z", work, can_set_work_hours: false };
    render(<TicketDetailPage />);

    expect(await screen.findByText("· diisi manual")).toBeTruthy();
    expect(screen.getByText("Tercatat di tiket: 7 menit.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /jam pengerjaan|^Ubah$/i })).toBeNull();
  });

  it("customer tidak melihat apa pun", async () => {
    api.me = { id: 9, master_role_id: 3, name: "Budi" };
    api.extra = { work, can_set_work_hours: true };
    render(<TicketDetailPage />);

    await screen.findByRole("heading", { name: "Tentang tiket ini" });
    expect(screen.queryByRole("button", { name: /jam pengerjaan|^Ubah$/i })).toBeNull();
    expect(document.body.textContent).not.toMatch(/jam pengerjaan|3 jam 30 menit/i);
  });
});
