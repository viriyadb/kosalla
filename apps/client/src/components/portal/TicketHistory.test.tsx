import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import TicketHistory from "./TicketHistory";
import type { TicketHistoryItem } from "@/lib/ticket-assignment";

// Stub manual (bukan vi.fn): di Vitest 4 penolakan promise dari vi.fn yang sudah
// di-reset/clear ikut terlapor sebagai galat test walau sudah ditangkap komponen.
const stub = vi.hoisted(() => ({
  calls: [] as unknown[],
  impl: (async () => []) as (id: number | string) => Promise<TicketHistoryItem[]>,
}));
vi.mock("@/lib/ticket-assignment", () => ({
  getTicketHistory: (id: number | string) => {
    stub.calls.push(id);
    return stub.impl(id);
  },
}));

const load = {
  mockResolvedValue: (rows: TicketHistoryItem[]) => {
    stub.impl = async () => rows;
  },
};

beforeEach(() => {
  stub.calls = [];
  stub.impl = async () => [];
});
afterEach(() => cleanup());

describe("TicketHistory", () => {
  it("renders each event with title, detail, and the event count", async () => {
    load.mockResolvedValue([
      { id: 1, type: "created", at: "2026-11-24T02:15:00Z", title: "Tiket dibuat oleh Hendra Gunawan", detail: null, actor: { id: 1, name: "Hendra Gunawan" } },
      { id: 2, type: "pic_auto", at: "2026-11-24T03:42:00Z", title: "PIC otomatis: Sari Wulandari", detail: "Tiket aktif paling sedikit (2).", actor: null },
    ]);

    render(<TicketHistory ticketId={7} />);

    expect(await screen.findByText("PIC otomatis: Sari Wulandari")).toBeTruthy();
    expect(screen.getByText("Tiket dibuat oleh Hendra Gunawan")).toBeTruthy();
    expect(screen.getByText("Tiket aktif paling sedikit (2).")).toBeTruthy();
    expect(screen.getByText("2 kejadian").className).toContain("text-[var(--k-muted)]");
    expect(document.body.innerHTML).not.toContain("text-slate-400");
    expect(screen.getByRole("heading", { level: 2, name: "Riwayat" })).toBeTruthy();
    // Kartunya di kolom sempit (280 px): tanggal di bawah judul, bukan kolom sendiri.
    const title = screen.getByText("Tiket dibuat oleh Hendra Gunawan");
    expect(title.parentElement?.textContent).toMatch(/Tiket dibuat oleh Hendra Gunawan.*24 Nov 2026/);
    expect(stub.calls).toEqual([7]);
  });

  it("explains that old tickets have no history", async () => {
    load.mockResolvedValue([]);

    render(<TicketHistory ticketId={7} />);

    expect(
      await screen.findByText("Belum ada riwayat. Tiket yang dibuat sebelum fitur ini tidak punya riwayat.")
    ).toBeTruthy();
  });

  it("shows an error message when loading fails", async () => {
    stub.impl = async () => {
      throw new Error("Forbidden");
    };

    render(<TicketHistory ticketId={7} />);

    expect(await screen.findByText("Gagal memuat riwayat: Forbidden")).toBeTruthy();
  });

  it("reloads when refreshKey changes", async () => {
    load.mockResolvedValue([]);
    const { rerender } = render(<TicketHistory ticketId={7} refreshKey={0} />);
    await screen.findByText(/Belum ada riwayat/);

    rerender(<TicketHistory ticketId={7} refreshKey={1} />);
    await screen.findByText(/Belum ada riwayat/);

    expect(stub.calls).toHaveLength(2);
  });
});
