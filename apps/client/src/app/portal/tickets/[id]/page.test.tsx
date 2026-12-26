import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";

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
  apiFetch: (path: string) => {
    if (path === "/auth/me") return Promise.resolve({ user: api.me });
    if (path === "/portal/tickets/5") return Promise.resolve({ data: { ...ticket, status: api.status } });
    if (path === "/tickets/5/comments") return Promise.resolve({ comments: [] });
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
vi.mock("@/components/portal/RichTextEditor", () => ({ default: () => <textarea aria-label="Balasan" /> }));
vi.mock("@/components/portal/AttachmentPicker", () => ({ default: () => null }));
vi.mock("@/components/portal/TicketPdfButton", () => ({ TicketPdfButton: () => <button type="button">Unduh PDF</button> }));
vi.mock("@/components/portal/TicketAssignmentCard", () => ({ default: () => <h3>Penugasan</h3> }));
vi.mock("@/components/portal/TicketSlaCard", () => ({ default: () => <p>giliran</p> }));
vi.mock("@/components/portal/TicketHistory", () => ({ default: () => <h3>Riwayat</h3> }));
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
    await within(header).findByText("Ditutup");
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
