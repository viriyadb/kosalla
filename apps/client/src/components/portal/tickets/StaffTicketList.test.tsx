import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import StaffTicketList, { type StaffTicketListProps, type StaffTicketRow } from "./StaffTicketList";

const row = (over: Partial<StaffTicketRow>): StaffTicketRow => ({
  id: 1,
  ticket_number: "TCK-1",
  subject: "Gateway",
  status: "open",
  created_at: "2026-12-20T03:00:00Z",
  stage: "dikerjakan",
  organization: { id: 1, name: "PT Satu" },
  ...over,
});

function setup(over: Partial<StaffTicketListProps> = {}) {
  const props: StaffTicketListProps = {
    rows: [row({})],
    loading: false,
    error: "",
    onRetry: vi.fn(),
    stats: { open: 38, closed: 212, avgResponseMs: 5_340_000 },
    statsLoading: false,
    statsFailed: false,
    stage: "semua",
    onStageChange: vi.fn(),
    organizations: [{ id: 1, name: "PT Satu" }, { id: 2, name: "PT Dua" }],
    organizationId: "",
    organizationName: "-",
    onOrganizationChange: vi.fn(),
    years: [2026, 2025],
    year: "",
    onYearChange: vi.fn(),
    search: "",
    onSearchChange: vi.fn(),
    page: 1,
    lastPage: 10,
    total: 250,
    perPage: 25,
    pageRows: 25,
    onPageChange: vi.fn(),
    onPerPageChange: vi.fn(),
    canExport: true,
    onExport: vi.fn(),
    onReload: vi.fn(),
    ...over,
  };
  return { props, ...render(<StaffTicketList {...props} />) };
}
const line = (id: number) => document.querySelector(`a[href="/portal/tickets/${id}"]`) as HTMLElement;

afterEach(() => cleanup());

describe("StaffTicketList", () => {
  it("baris menautkan ke detail dan memuat judul, organisasi, nomor, PIC, pelacak, sisa SLA, tanpa tabel", () => {
    const { container } = setup({
      rows: [
        row({ id: 1, pic_name: "Andi Engineer", sla: { side: "viriya", minutes_left: -125, late: true } }),
        row({ id: 2, ticket_number: "TCK-2", stage: "diterima", pic_name: null, sla: { side: "viriya", minutes_left: 35, late: false } }),
        row({ id: 3, ticket_number: "TCK-3", sla: { side: "customer", minutes_left: 900, late: false } }),
        row({ id: 4, ticket_number: "TCK-4", sla: null }),
      ],
    });

    expect(line(1).textContent).toContain("Gateway");
    expect(line(1).textContent).toContain("PT Satu · TCK-1. PIC: Andi Engineer");
    const late = within(line(1)).getByText("Lewat 2j 05m");
    expect(late.className).toContain("--k-signal");
    expect(within(line(1)).getByRole("img", { name: "Status: Dikerjakan" }).getAttribute("data-tone")).toBe("late");

    expect(line(2).textContent).toContain("PT Satu · TCK-2. Belum ada PIC");
    expect(within(line(2)).getByText("35 mnt lagi")).toBeTruthy();
    expect(within(line(2)).getByRole("img", { name: "Status: Diterima" }).getAttribute("data-tone")).toBe("petrol");
    expect(within(line(3)).getByText("Giliran customer")).toBeTruthy();
    expect(within(line(4)).getByText("Tanpa SLA")).toBeTruthy();
    expect(container.querySelector("table")).toBeNull();
  });

  it("tiket selesai tidak menampilkan label SLA, juga bila tahap hanya diketahui dari status", () => {
    setup({
      rows: [
        row({ id: 1, stage: "selesai", status: "closed", sla: { side: "viriya", minutes_left: -10, late: true } }),
        row({ id: 2, stage: undefined, status: "close", sla: null }),
      ],
    });
    for (const id of [1, 2]) {
      expect(line(id).lastElementChild!.textContent).toBe("Selesai");
      expect(line(id).textContent).not.toMatch(/Lewat|lagi|Tanpa SLA/);
      expect(within(line(id)).getByRole("img", { name: "Status: Selesai" }).getAttribute("data-tone")).toBe("petrol");
    }
  });

  it("lencana prioritas hanya untuk Tinggi dan Mendesak", () => {
    setup({ rows: ["low", "normal", "medium", "high", "urgent"].map((priority, i) => row({ id: i + 1, priority })) });
    expect(within(line(4)).getByText("Prioritas Tinggi")).toBeTruthy();
    expect(within(line(5)).getByText("Prioritas Mendesak")).toBeTruthy();
    expect(screen.getAllByText(/^Prioritas/)).toHaveLength(2);
  });

  it("judul, kalimat ringkas, dan tombol tahap memakai hitungan yang sama", () => {
    const { props } = setup({ stage: "berjalan" });
    expect(screen.getByRole("heading", { level: 1, name: "Tiket" })).toBeTruthy();
    expect(screen.getByText("38 tiket berjalan, 212 selesai.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Semua 250" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Berjalan 38" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Selesai 212" }));
    expect(props.onStageChange).toHaveBeenCalledWith("selesai");
  });

  it.each([{ statsLoading: true }, { statsFailed: true }])("angka belum ada (%o): kalimat ringkas dan hitungan tahap tidak tampil", (over) => {
    setup(over);
    expect(screen.queryByText(/tiket berjalan/)).toBeNull();
    expect(screen.getByRole("button", { name: "Berjalan" })).toBeTruthy();
    expect(screen.getByText("Tiket terbuka").previousElementSibling?.textContent).toBe(over.statsFailed ? "–" : "…");
  });

  it("memuat, kosong, dan tidak ada yang cocok", () => {
    setup({ loading: true });
    expect(screen.getByText("Memuat tiket…")).toBeTruthy();
    expect(screen.queryByText("Gateway")).toBeNull();
    cleanup();
    setup({ rows: [], pageRows: 0 });
    expect(screen.getByText("Belum ada tiket.")).toBeTruthy();
    cleanup();
    setup({ rows: [], search: "zzz" });
    expect(screen.getByText("Tidak ada tiket yang cocok.")).toBeTruthy();
  });

  it("gagal: pesan dan Coba lagi, tanpa baris lama atau tulisan kosong", () => {
    const { props } = setup({ error: "Gagal memuat tiket" });
    expect(screen.getByRole("alert").textContent).toContain("Gagal memuat tiket");
    expect(screen.queryByText("Gateway")).toBeNull();
    expect(screen.queryByText("Belum ada tiket.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
    expect(props.onRetry).toHaveBeenCalledTimes(1);
  });

  it("Unduh PDF hanya bila boleh; Muat ulang, organisasi, tahun, dan cari meneruskan pilihannya", () => {
    const { props } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Unduh PDF" }));
    expect(props.onExport).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
    expect(props.onReload).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText("Organisasi"), { target: { value: "2" } });
    expect(props.onOrganizationChange).toHaveBeenCalledWith(2);
    fireEvent.change(screen.getByLabelText("Tahun"), { target: { value: "2025" } });
    expect(props.onYearChange).toHaveBeenCalledWith(2025);
    fireEvent.change(screen.getByLabelText("Cari tiket"), { target: { value: "gudang" } });
    expect(props.onSearchChange).toHaveBeenCalledWith("gudang");
    cleanup();

    setup({ canExport: false, organizations: [], organizationName: "PT Satu", organizationId: 1 });
    expect(screen.queryByRole("button", { name: "Unduh PDF" })).toBeNull();
    expect(screen.queryByLabelText("Organisasi")).toBeNull();
    expect(screen.getByText("PT Satu")).toBeTruthy();
  });

  it("susunan satu kolom di layar sempit: kolom baris hanya mulai md", () => {
    setup();
    const cols = line(1).className.split(/\s+/).filter((c) => c.includes("grid-cols"));
    expect(cols.length).toBeGreaterThan(0);
    expect(cols.every((c) => /^(md|lg):/.test(c))).toBe(true);
  });
});
