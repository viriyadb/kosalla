import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";

vi.mock("@/lib/ticket-ai", async (orig) => ({
  ...(await orig<typeof import("@/lib/ticket-ai")>()),
  createTicketSummary: vi.fn(),
  getTicketAi: vi.fn(),
}));

import { createTicketSummary, getTicketAi, type SummaryRow } from "@/lib/ticket-ai";
import TicketAiSummaryCard from "./TicketAiSummaryCard";

const create = vi.mocked(createTicketSummary);
const flags = vi.mocked(getTicketAi);

const row: SummaryRow = {
  masalah: "Tablespace penuh",
  sudah_dicoba: "Hapus archive log",
  posisi: "Menunggu engineer",
  created_at: "2026-12-16T03:00:00Z",
  created_by: "Staf Uji",
  stale: false,
};

beforeEach(() => {
  create.mockReset().mockResolvedValue(row);
  flags.mockReset().mockResolvedValue({ draft: true, summary: true, latest_summary: row });
});
afterEach(() => cleanup());

describe("TicketAiSummaryCard", () => {
  it("empty state shows Ringkas button and creates summary", async () => {
    render(<TicketAiSummaryCard ticketId={5} initial={null} />);

    fireEvent.click(screen.getByRole("button", { name: "✦ Ringkas" }));

    expect(await screen.findByText("Tablespace penuh")).toBeTruthy();
    expect(create).toHaveBeenCalledWith(5);
  });

  it("shows three rows and author", () => {
    render(<TicketAiSummaryCard ticketId={5} initial={row} />);

    expect(screen.getByRole("heading", { level: 2, name: "Ringkasan AI" })).toBeTruthy();
    expect(screen.getByText("Masalah")).toBeTruthy();
    expect(screen.getByText("Sudah dicoba")).toBeTruthy();
    expect(screen.getByText("Posisi sekarang")).toBeTruthy();
    expect(screen.getByText("Hapus archive log")).toBeTruthy();
    expect(screen.getByText(/oleh Staf Uji/)).toBeTruthy();
    expect(screen.queryByText("Ada pesan baru sejak ringkasan")).toBeNull();
  });

  it("stale shows notice and Ringkas lagi", async () => {
    render(<TicketAiSummaryCard ticketId={5} initial={{ ...row, stale: true }} />);

    expect(screen.getByText("Ada pesan baru sejak ringkasan")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "✦ Ringkas lagi" }));
    await waitFor(() => expect(create).toHaveBeenCalledWith(5));
    await waitFor(() => expect(screen.queryByText("Ada pesan baru sejak ringkasan")).toBeNull());
  });

  it("tiket ditutup setelah ringkasan: penanda menyebut penutupan dan Ringkas lagi tampil", async () => {
    render(<TicketAiSummaryCard ticketId={5} initial={{ ...row, stale: true, stale_reason: "ticket_closed" }} />);

    expect(screen.getByText("Tiket ditutup setelah ringkasan ini dibuat")).toBeTruthy();
    expect(screen.queryByText("Ada pesan baru sejak ringkasan")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "✦ Ringkas lagi" }));
    await waitFor(() => expect(create).toHaveBeenCalledWith(5));
  });

  it("alasan pesan baru (atau server lama tanpa alasan) tetap memakai teks pesan baru", () => {
    render(<TicketAiSummaryCard ticketId={5} initial={{ ...row, stale: true, stale_reason: "new_messages" }} />);

    expect(screen.getByText("Ada pesan baru sejak ringkasan")).toBeTruthy();
  });

  it("refreshKey reloads stale flag", async () => {
    flags.mockResolvedValue({ draft: true, summary: true, latest_summary: { ...row, stale: true } });
    const { rerender } = render(<TicketAiSummaryCard ticketId={5} initial={row} refreshKey={0} />);

    rerender(<TicketAiSummaryCard ticketId={5} initial={row} refreshKey={1} />);

    expect(await screen.findByText("Ada pesan baru sejak ringkasan")).toBeTruthy();
  });

  it("error message on failure", async () => {
    create.mockRejectedValue(new Error("Asisten sedang tidak tersedia, coba lagi nanti."));
    render(<TicketAiSummaryCard ticketId={5} initial={null} />);

    fireEvent.click(screen.getByRole("button", { name: "✦ Ringkas" }));

    expect(await screen.findByText("Asisten sedang tidak tersedia, coba lagi nanti.")).toBeTruthy();
  });
});
