import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";

vi.mock("@/lib/assistant", async (orig) => ({
  ...(await orig<typeof import("@/lib/assistant")>()),
  listStaffConversations: vi.fn(),
  getStaffConversation: vi.fn(),
}));

import { getStaffConversation, listStaffConversations, type StaffConvRow } from "@/lib/assistant";
import AssistantConversationsPanel from "./AssistantConversationsPanel";

const list = vi.mocked(listStaffConversations);
const detail = vi.mocked(getStaffConversation);

const rows: StaffConvRow[] = [
  { id: 1, organization: "PT Uji", user: "Customer Uji", first_question: "Lisensi habis?", outcome: "belum_terjawab", ticket_id: null, ticket_number: null, updated_at: "2026-12-16T03:00:00Z" },
  { id: 2, organization: "PT Uji", user: "Customer Uji", first_question: "DB lambat", outcome: "jadi_tiket", ticket_id: 9, ticket_number: "TCK-1-0001", updated_at: "2026-12-16T03:00:00Z" },
  { id: 3, organization: "PT Uji", user: "Customer Uji", first_question: "Halo", outcome: null, ticket_id: null, ticket_number: null, updated_at: null },
  { id: 4, organization: "PT Uji", user: "Customer Uji", first_question: "bifast error", outcome: "produk_lain", ticket_id: null, ticket_number: null, updated_at: null },
];

beforeEach(() => {
  list.mockReset().mockResolvedValue({ data: rows, meta: { current_page: 1, last_page: 1, total: 3 } });
  detail.mockReset().mockResolvedValue({
    id: 1, outcome: "belum_terjawab", ticket_id: null, offer_ticket: true, organization: "PT Uji", user: "Customer Uji", ticket_number: null,
    messages: [
      { id: 10, role: "user", content: "Lisensi habis?", sources: [], unanswered: false, blocked: false, feedback: null, created_at: null },
      { id: 11, role: "assistant", content: "Maaf, belum tersedia.", sources: [], unanswered: true, blocked: false, feedback: "belum", created_at: null },
    ],
  });
});
afterEach(() => cleanup());

describe("AssistantConversationsPanel", () => {
  it("satu judul h1 baku", async () => {
    render(<AssistantConversationsPanel />);
    await screen.findByText("Lisensi habis?");
    const h1 = screen.getAllByRole("heading", { level: 1 });
    expect(h1.map((h) => h.textContent)).toEqual(["Percakapan Asisten"]);
    expect(h1[0].className).toContain("sm:text-[40px]");
  });

  it("lists conversations with outcome labels", async () => {
    render(<AssistantConversationsPanel />);

    expect(await screen.findByText("Lisensi habis?")).toBeTruthy();
    expect(screen.getByText("Belum terjawab")).toBeTruthy();
    expect(screen.getByText("Jadi tiket TCK-1-0001")).toBeTruthy();
    expect(screen.getByText("Berjalan")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /artikel/i })).toBeNull();
  });

  it("produk lain: label di daftar dan penanda di isi percakapan", async () => {
    detail.mockResolvedValue({
      id: 4, outcome: "produk_lain", ticket_id: null, offer_ticket: true, organization: "PT Uji", user: "Customer Uji", ticket_number: null,
      messages: [
        { id: 12, role: "user", content: "bifast error", sources: [], unanswered: false, blocked: false, feedback: null, created_at: null },
        { id: 13, role: "assistant", content: "Maaf, produk tidak terdaftar.", sources: [], unanswered: false, blocked: false, other_product: true, feedback: null, created_at: null },
      ],
    });
    render(<AssistantConversationsPanel />);

    expect((await screen.findByText("Produk lain")).className).toContain("bg-orange-50");
    fireEvent.click(screen.getByText("bifast error"));

    expect(await screen.findByText("Maaf, produk tidak terdaftar.")).toBeTruthy();
    expect(screen.getByText("Ditolak: produk lain")).toBeTruthy();
    expect(screen.queryByText("Belum terjawab (AI)")).toBeNull();
  });

  it("unanswered filter refetches with belum_terjawab=1", async () => {
    render(<AssistantConversationsPanel />);
    await screen.findByText("Lisensi habis?");

    fireEvent.click(screen.getByLabelText("Belum terjawab saja"));

    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ unanswered: true, page: 1, days: null }));
  });

  it("opens detail on row click", async () => {
    render(<AssistantConversationsPanel />);

    fireEvent.click(await screen.findByText("Lisensi habis?"));

    expect(await screen.findByText("Maaf, belum tersedia.")).toBeTruthy();
    expect(detail).toHaveBeenCalledWith(1);
    expect(screen.getByText("Umpan balik: Belum terjawab")).toBeTruthy();
  });

  it("isi percakapan terbuka di panel samping, bukan di bawah daftar", async () => {
    render(<AssistantConversationsPanel />);

    fireEvent.click(await screen.findByRole("button", { name: "Lisensi habis?" }));

    const panel = await screen.findByRole("dialog", { name: "Isi percakapan" });
    expect(panel.textContent).toContain("Maaf, belum tersedia.");
    fireEvent.click(screen.getByRole("button", { name: "Tutup panel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("rentang hari dikirim ke server dan kembali ke halaman 1", async () => {
    list.mockResolvedValue({ data: rows, meta: { current_page: 1, last_page: 3, total: 50 } });
    render(<AssistantConversationsPanel />);
    await screen.findByText("Lisensi habis?");
    expect(list).toHaveBeenLastCalledWith({ unanswered: false, page: 1, days: null });

    fireEvent.click(screen.getByRole("button", { name: "Berikutnya" }));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ unanswered: false, page: 2, days: null }));
    fireEvent.change(screen.getByLabelText("Rentang waktu"), { target: { value: "7" } });

    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ unanswered: false, page: 1, days: 7 }));
  });

  it("panel memuat ringkasan dan menjelaskan pesan yang belum dijawab Sala", async () => {
    detail.mockResolvedValue({
      id: 3, outcome: null, ticket_id: null, offer_ticket: false, organization: "PT Uji", user: "Customer Uji", ticket_number: null,
      messages: [{ id: 20, role: "user", content: "Halo", sources: [], unanswered: false, blocked: false, feedback: null, created_at: "2026-12-29T03:43:00Z" }],
    });
    render(<AssistantConversationsPanel />);

    fireEvent.click(await screen.findByRole("button", { name: "Halo" }));

    const panel = await screen.findByRole("dialog");
    for (const text of ["Organisasi", "Customer", "Hasil", "Dimulai", "1 pesan"]) expect(panel.textContent).toContain(text);
    expect(panel.textContent).toContain("10.43");
    expect(panel.textContent).toContain("Sala belum membalas pesan terakhir ini.");
  });

  it("percakapan yang sudah dibalas tidak diberi keterangan belum dibalas; yang jadi tiket menaut ke tiketnya", async () => {
    detail.mockResolvedValue({
      id: 2, outcome: "jadi_tiket", ticket_id: 9, offer_ticket: false, organization: "PT Uji", user: "Customer Uji", ticket_number: "TCK-1-0001",
      messages: [
        { id: 21, role: "user", content: "DB", sources: [], unanswered: false, blocked: false, feedback: null, created_at: null },
        { id: 22, role: "assistant", content: "Cek listener.", sources: [], unanswered: false, blocked: false, feedback: null, created_at: null },
      ],
    });
    render(<AssistantConversationsPanel />);

    fireEvent.click(await screen.findByRole("button", { name: "DB lambat" }));

    const link = await screen.findByRole("link", { name: "Buka tiket TCK-1-0001" });
    expect(link.getAttribute("href")).toBe("/portal/tickets/9");
    expect(screen.queryByText(/belum membalas/)).toBeNull();
  });
});
