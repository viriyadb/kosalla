import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const fetchOrgTickets = vi.hoisted(() => vi.fn());
const exportOrgTickets = vi.hoisted(() => vi.fn());
const downloadPdf = vi.hoisted(() => vi.fn());
vi.mock("@/lib/dashboard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/dashboard")>()),
  fetchOrgTickets,
  exportOrgTickets,
}));
vi.mock("@/lib/ticket-pdf", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ticket-pdf")>()),
  downloadPdf,
}));
vi.mock("@/lib/organizations", () => ({ getOrganizations: vi.fn().mockResolvedValue([{ id: 1, name: "PT Arta" }]) }));
vi.mock("./StatusDonut", () => ({ StatusDonut: () => null }));
vi.mock("@/components/admin/ResolutionTimeCard", () => ({ default: () => null }));

import { DashboardOverview } from "./DashboardOverview";

beforeEach(() => localStorage.clear());
afterEach(() => cleanup());

describe("DashboardOverview", () => {
  it("menulis 'diisi manual' di sel durasi hanya untuk tiket yang memakai jam pengerjaan", async () => {
    fetchOrgTickets.mockResolvedValue({
      tickets: [
        { id: 1, ticket_number: "TCK-1", subject: "A", created_at: "2026-02-02 10:00:00", duration_ms: 12_600_000, duration_manual: true, sla_status: "within" },
        { id: 2, ticket_number: "TCK-2", subject: "B", created_at: "2026-02-01 10:00:00", duration_ms: 420_000, duration_manual: false, sla_status: "within" },
      ],
      summary: null,
    });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <DashboardOverview />
      </QueryClientProvider>
    );

    const manual = (await screen.findByText("TCK-1")).closest("tr")!;
    const biasa = screen.getByText("TCK-2").closest("tr")!;
    const durasi = within(manual).getAllByRole("cell")[3];
    expect(within(durasi).getByText("3j 30m")).toBeTruthy();
    expect(within(durasi).getByText("diisi manual")).toBeTruthy();
    expect(within(biasa).getByText("7 mnt")).toBeTruthy();
    expect(within(biasa).queryByText("diisi manual")).toBeNull();
  });

  const SUMMARY = { total: 5, open: 2, closed: 3, resolved_count: 3, within_sla: 2, breached_sla: 1, avg_ms: 5_400_000, sla_pct: 67, target_hours: 4 };
  async function buka() {
    fetchOrgTickets.mockReset().mockResolvedValue({ tickets: [], summary: SUMMARY });
    exportOrgTickets.mockReset().mockResolvedValue(undefined);
    downloadPdf.mockReset().mockResolvedValue(undefined);
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <DashboardOverview />
      </QueryClientProvider>
    );
    await screen.findByText("Belum ada tiket di organisasi ini.");
  }

  it("berbahasa Indonesia dengan angka yang sama", async () => {
    await buka();
    const angka = (label: string) => screen.getByText(label, { selector: "p" }).previousSibling?.textContent;
    expect([angka("Total tiket"), angka("Terbuka"), angka("Ditutup"), angka("Rata-rata penyelesaian")]).toEqual(["5", "2", "3", "1j 30m"]);
    expect(within(screen.getByRole("list")).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Terbuka240%", "Ditutup360%"]);
    expect(screen.getAllByText("Langsung").length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/Open|Closed|Export|Refresh|Real-time|Avg/);
  });

  it("saringan dan tombol setinggi 44 px", async () => {
    await buka();
    for (const label of ["Organisasi", "Dari tanggal", "Sampai tanggal", "Status"]) expect(screen.getByLabelText(label).className).toMatch(/\bh-11\b/);
    for (const name of ["Unduh Excel", "Unduh PDF", "Muat ulang"]) expect(screen.getByRole("button", { name }).className).toMatch(/\bmin-h-11\b/);
  });

  it("unduhan dan muat ulang memakai saringan yang sama seperti sebelumnya", async () => {
    await buka();
    fireEvent.change(screen.getByLabelText("Dari tanggal"), { target: { value: "2026-12-01" } });
    fireEvent.change(screen.getByLabelText("Sampai tanggal"), { target: { value: "2026-12-28" } });
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "closed" } });
    fireEvent.click(screen.getByRole("button", { name: "Unduh Excel" }));
    await waitFor(() =>
      expect(exportOrgTickets).toHaveBeenCalledWith(1, { from: "2026-12-01", to: "2026-12-28", status: "closed" }, expect.stringMatching(/^report-tiket-1-.*\.xlsx$/))
    );
    fireEvent.click(screen.getByRole("button", { name: "Unduh PDF" }));
    await waitFor(() => expect(downloadPdf).toHaveBeenCalledTimes(1));
    for (const isi of ["2026-12-01", "2026-12-28", "closed"]) expect(downloadPdf.mock.calls[0][0]).toContain(isi);
    fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
    await waitFor(() => expect(fetchOrgTickets).toHaveBeenCalledTimes(2));
    expect(fetchOrgTickets).toHaveBeenLastCalledWith(1);
  });

  it("tanggal di nama berkas Excel memakai WIB", async () => {
    // 31 Des 01.30 WIB masih 30 Des di UTC.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-30T18:30:00Z") });
    try {
      await buka();
      fireEvent.click(screen.getByRole("button", { name: "Unduh Excel" }));
      await waitFor(() => expect(exportOrgTickets).toHaveBeenCalledTimes(1));
      expect(exportOrgTickets.mock.calls[0][2]).toBe("report-tiket-1-2026-12-31.xlsx");
    } finally {
      vi.useRealTimers();
    }
  });
});
