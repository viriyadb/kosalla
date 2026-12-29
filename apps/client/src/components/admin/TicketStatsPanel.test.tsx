import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor, within } from "@testing-library/react";

vi.mock("@/lib/ticket-stats", async (orig) => ({ ...(await orig<typeof import("@/lib/ticket-stats")>()), getTicketStats: vi.fn() }));
vi.mock("@/lib/organizations", () => ({ getOrganizations: vi.fn().mockResolvedValue([{ id: 5, name: "PT Arta Finance" }]) }));

import { getTicketStats, type TicketStats } from "@/lib/ticket-stats";
import TicketStatsPanel from "./TicketStatsPanel";

const mocked = vi.mocked(getTicketStats);
const data: TicketStats = {
  granularity: "w",
  from: "2026-06-03",
  to: "2026-12-01",
  buckets: [
    { start: "2026-06-03", end: "2026-06-04", label: "3 Jun", partial: true, in: 1, out: 0 },
    { start: "2026-06-05", end: "2026-12-01", label: "5 Jun", partial: false, in: 9, out: 6 },
  ],
  summary: { in: 10, out: 6, open_now: 7, avg_resolution_hours: 23 },
  products: [
    { id: 3, name: "PostgreSQL", in: 6, open: 2 },
    { id: null, name: "Tanpa produk", in: 4, open: 1 },
  ],
};

beforeEach(() => {
  mocked.mockReset();
  mocked.mockResolvedValue(data);
});
afterEach(() => cleanup());

describe("TicketStatsPanel", () => {
  it("shows tiles, the open-trend sentence and a partial-period note", async () => {
    render(<TicketStatsPanel />);

    await waitFor(() => expect(screen.getByText("Masih terbuka sekarang")).toBeTruthy());
    expect(mocked).toHaveBeenCalledWith({ range: "d30", from: undefined, to: undefined, organizationId: undefined, productId: undefined });
    expect(screen.getByText("23 jam")).toBeTruthy();
    expect(screen.getByText(/tiket terbuka bertambah 4/)).toBeTruthy();
    expect(screen.getByText(/hanya sebagian/)).toBeTruthy();
  });

  it("semua kontrol setinggi 44 px dan tidak ada kata Open", async () => {
    render(<TicketStatsPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Lihat produk sebagai tabel" }));
    expect(screen.getByRole("columnheader", { name: "Terbuka" })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\bopen\b/i);
    fireEvent.click(screen.getByRole("button", { name: "Pilih tanggal" }));
    for (const label of ["Organisasi", "Dari", "Sampai"]) expect(screen.getByLabelText(label).className).toMatch(/\bh-11\b/);
    for (const button of screen.getAllByRole("button")) expect(button.className).toMatch(/\bmin-h-11\b/);
  });

  it("switches range and organisation", async () => {
    render(<TicketStatsPanel />);
    await waitFor(() => expect(mocked).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("button", { name: "6 bulan" }));
    await waitFor(() => expect(mocked).toHaveBeenLastCalledWith(expect.objectContaining({ range: "m6" })));

    await waitFor(() => expect(screen.getByRole("option", { name: "PT Arta Finance" })).toBeTruthy());
    fireEvent.change(screen.getByLabelText("Organisasi"), { target: { value: "5" } });
    await waitFor(() => expect(mocked).toHaveBeenLastCalledWith(expect.objectContaining({ organizationId: 5 })));
  });

  it("filters by product from the bar list and clears the chip", async () => {
    render(<TicketStatsPanel />);
    await waitFor(() => expect(screen.getByRole("button", { name: "PostgreSQL: 6 tiket masuk, 2 masih terbuka" })).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: "PostgreSQL: 6 tiket masuk, 2 masih terbuka" }));
    await waitFor(() => expect(mocked).toHaveBeenLastCalledWith(expect.objectContaining({ productId: 3 })));
    expect(screen.getByText("Produk:")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Hapus filter produk" }));
    await waitFor(() => expect(mocked).toHaveBeenLastCalledWith(expect.objectContaining({ productId: undefined })));
  });

  it("shows the trend as a table", async () => {
    render(<TicketStatsPanel />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Lihat tren sebagai tabel" })).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: "Lihat tren sebagai tabel" }));

    const table = screen.getByRole("table", { name: "Tiket masuk dan selesai" });
    const rows = within(table).getAllByRole("row");
    expect(within(rows[2]).getByText("+3")).toBeTruthy();
  });

  it("asks for custom dates and shows a server error", async () => {
    render(<TicketStatsPanel />);
    await waitFor(() => expect(mocked).toHaveBeenCalled());
    mocked.mockRejectedValueOnce(new Error("Tanggal akhir tidak boleh sebelum tanggal awal."));

    fireEvent.click(screen.getByRole("button", { name: "Pilih tanggal" }));
    fireEvent.change(screen.getByLabelText("Dari"), { target: { value: "2026-11-30" } });
    fireEvent.change(screen.getByLabelText("Sampai"), { target: { value: "2026-11-25" } });
    fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));

    await waitFor(() => expect(screen.getByText("Tanggal akhir tidak boleh sebelum tanggal awal.")).toBeTruthy());
    expect(mocked).toHaveBeenLastCalledWith(expect.objectContaining({ range: "custom", from: "2026-11-30", to: "2026-11-25" }));
  });
});
