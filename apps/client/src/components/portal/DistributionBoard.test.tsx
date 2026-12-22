import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor, within } from "@testing-library/react";
import DistributionBoard from "./DistributionBoard";
import { distributeTicket, type Distribution } from "@/lib/projects";

vi.mock("@/lib/projects", async (orig) => {
  const real = await orig<typeof import("@/lib/projects")>();
  return { ...real, distributeTicket: vi.fn() };
});

const data: Distribution = {
  waiting: [
    {
      id: 11,
      ticket_number: "TCK-11",
      subject: "Integrasi API timeout",
      priority: "high",
      created_at: "2026-12-01T01:00:00Z",
      organization: "PT A",
      project: "Migrasi Data Gudang",
      team_groups: [
        { id: 4, name: "Divisi Aplikasi" },
        { id: 3, name: "Divisi Database" },
      ],
    },
  ],
  done_today: [{ ticket_id: 9, ticket_number: "TCK-9", subject: "Laporan stok kosong", team: "Divisi Database", pic: "Sari Wulandari" }],
};

beforeEach(() => {
  vi.mocked(distributeTicket).mockReset();
});
afterEach(() => cleanup());

describe("DistributionBoard", () => {
  it("lists waiting tickets as cards with priority, waiting time, project and today's list", () => {
    render(<DistributionBoard data={data} onChanged={vi.fn()} now={new Date("2026-12-01T03:00:00Z")} />);

    const card = screen.getByText("Integrasi API timeout").closest("article") as HTMLElement;
    expect(within(card).getByText("Migrasi Data Gudang", { exact: false })).toBeTruthy();
    expect(within(card).getByText("PT A", { exact: false })).toBeTruthy();
    expect(within(card).getByText("Tinggi")).toBeTruthy();
    expect(within(card).getByText("menunggu 2 jam")).toBeTruthy();
    const select = within(card).getByLabelText("Divisi untuk TCK-11") as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.text)).toEqual(["Pilih divisi…", "Divisi Aplikasi", "Divisi Database"]);
    expect(screen.getByRole("heading", { name: "Sudah didistribusikan hari ini · 1" })).toBeTruthy();
    expect(screen.getByText("Sari Wulandari", { exact: false })).toBeTruthy();
    expect(screen.getByText("Laporan stok kosong")).toBeTruthy();
    expect(screen.getByText("Tiket proyek Anda masuk ke sini dulu. Setelah Anda memilih divisi, sistem memilih PIC yang paling sedikit memegang tiket.")).toBeTruthy();
    expect(screen.queryByText(/bukan divisi proyek ini/)).toBeNull();
  });

  it("asks for a division first, then distributes and reports the PIC", async () => {
    vi.mocked(distributeTicket).mockResolvedValue({ message: "ok", data: { pic: { id: 2, name: "Sari Wulandari" }, team: { id: 3, name: "Divisi Database" }, note: null } });
    const onChanged = vi.fn();
    render(<DistributionBoard data={data} onChanged={onChanged} />);

    fireEvent.click(screen.getByRole("button", { name: "Distribusikan" }));
    const row = screen.getByText("Integrasi API timeout").closest("article") as HTMLElement;
    expect(within(row).getByText("Pilih divisi dulu.")).toBeTruthy();
    expect(distributeTicket).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Divisi untuk TCK-11"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Distribusikan" }));

    await waitFor(() => expect(distributeTicket).toHaveBeenCalledWith(11, 3));
    expect(await screen.findByText("TCK-11 ke Divisi Database. PIC otomatis: Sari Wulandari.")).toBeTruthy();
    expect(onChanged).toHaveBeenCalled();
  });

  it("shows an empty queue", () => {
    render(<DistributionBoard data={{ waiting: [], done_today: [] }} onChanged={vi.fn()} />);
    expect(screen.getByText("Semua tiket sudah didistribusikan.")).toBeTruthy();
  });

  it("tidak memakai tabel (kartu juga nyaman di HP)", () => {
    const { container } = render(<DistributionBoard data={data} onChanged={vi.fn()} />);
    expect(container.querySelector("table")).toBeNull();
    expect(container.querySelectorAll("article")).toHaveLength(1);
  });

  it("shows a server error inside the ticket's own row (revisi T13)", async () => {
    vi.mocked(distributeTicket).mockRejectedValue(new Error("Tiket ini sudah didistribusikan."));
    render(<DistributionBoard data={data} onChanged={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("Divisi untuk TCK-11"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Distribusikan" }));

    const row = screen.getByText("Integrasi API timeout").closest("article") as HTMLElement;
    expect(await within(row).findByText("Tiket ini sudah didistribusikan.")).toBeTruthy();
  });

  it("menawarkan 'Sesuai produk' bila divisi produk di luar divisi proyek", () => {
    const withProduct: Distribution = {
      ...data,
      waiting: [{ ...data.waiting[0], product_name: "Oracle Database", product_team: { id: 7, name: "Divisi Oracle" } }],
    };
    render(<DistributionBoard data={withProduct} onChanged={vi.fn()} now={new Date("2026-12-01T03:00:00Z")} />);

    const select = screen.getByLabelText(/Divisi untuk/) as HTMLSelectElement;
    const texts = Array.from(select.options).map((o) => o.text);
    expect(texts).toContain("Sesuai produk: Oracle Database → Divisi Oracle");
    expect(Array.from(select.options).find((o) => o.text.startsWith("Sesuai produk"))?.value).toBe("7");
    expect(screen.getByText("Produk Oracle Database ditangani Divisi Oracle, yang bukan divisi proyek ini.")).toBeTruthy();
  });

  it("tidak menggandakan pilihan bila divisi produk sudah divisi proyek", () => {
    const same: Distribution = {
      ...data,
      waiting: [{ ...data.waiting[0], product_name: "Oracle Database", product_team: { id: 3, name: "Divisi Database" } }],
    };
    render(<DistributionBoard data={same} onChanged={vi.fn()} now={new Date("2026-12-01T03:00:00Z")} />);

    const texts = Array.from((screen.getByLabelText(/Divisi untuk/) as HTMLSelectElement).options).map((o) => o.text);
    expect(texts.some((t) => t.startsWith("Sesuai produk"))).toBe(false);
  });
});
