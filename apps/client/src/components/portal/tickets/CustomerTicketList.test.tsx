import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useLinkStatus: () => ({ pending: false }),
}));
const list = vi.hoisted(() => ({ fn: vi.fn() }));
vi.mock("@/lib/portal-tickets", async (orig) => ({ ...(await orig<typeof import("@/lib/portal-tickets")>()), getCustomerTickets: (p: unknown) => list.fn(p) }));

import CustomerTicketList from "./CustomerTicketList";
import { customerTicketQuery } from "@/lib/portal-tickets";

const NOW = new Date("2026-12-18T03:00:00Z");
const page = (data: unknown[], extra: Record<string, unknown> = {}) => ({
  data,
  current_page: 1,
  last_page: 1,
  per_page: 20,
  total: data.length,
  stage_counts: { berjalan: 3, selesai: 2, semua: 5 },
  years: [2027, 2026],
  ...extra,
});
const NO_FILTER = { period: "", priority: "", category: "" };
const row = {
  id: 11,
  ticket_number: "TCK-11",
  subject: "Koneksi putus",
  stage: "dikerjakan",
  last_actor_name: "Andi Engineer",
  last_actor_side: "viriya",
  last_activity_at: "2026-12-18T02:35:00Z",
  project_info: { id: 4, name: "Gudang Tahap 2" },
};

beforeEach(() => list.fn.mockReset().mockResolvedValue(page([row])));
afterEach(() => cleanup());

describe("CustomerTicketList", () => {
  it("chip tahap dengan jumlah, baris dengan jalur status, tag proyek, dan Detail tiket", async () => {
    render(<CustomerTicketList now={NOW} />);

    expect(await screen.findByText("Koneksi putus")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Tiket saya" })).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.className.includes("sm:text-[40px]"))).toEqual([true]);
    expect(screen.getByRole("link", { name: "Buat tiket" }).getAttribute("href")).toBe("/portal/tickets/new");
    expect(screen.getByRole("button", { name: "Berjalan 3" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Selesai 2" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Semua 5" })).toBeTruthy();
    expect(screen.getByText(/Andi Engineer membalas 25 menit lalu/)).toBeTruthy();
    expect(screen.getByText("Gudang Tahap 2")).toBeTruthy();
    expect(screen.getByRole("img", { name: "Status: Dikerjakan" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Detail tiket" }).getAttribute("href")).toBe("/portal/tickets/11");
    expect(list.fn).toHaveBeenLastCalledWith({ stage: "berjalan", q: "", page: 1, ...NO_FILTER });
    expect(document.body.textContent).not.toMatch(/SLA|Menunggu Anda/);
  });

  it("klik chip memuat ulang dengan tahap itu", async () => {
    render(<CustomerTicketList now={NOW} />);
    await screen.findByText("Koneksi putus");

    fireEvent.click(screen.getByRole("button", { name: "Selesai 2" }));

    await waitFor(() => expect(list.fn).toHaveBeenLastCalledWith({ stage: "selesai", q: "", page: 1, ...NO_FILTER }));
    expect(screen.getByRole("button", { name: "Selesai 2" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("cari nomor/judul dikirim ke API", async () => {
    render(<CustomerTicketList now={NOW} />);
    await screen.findByText("Koneksi putus");

    fireEvent.change(screen.getByRole("searchbox", { name: "Cari tiket" }), { target: { value: "TCK-11" } });

    await waitFor(() => expect(list.fn).toHaveBeenLastCalledWith({ stage: "berjalan", q: "TCK-11", page: 1, ...NO_FILTER }));
  });

  it("data diminta begitu halaman dibuka dan saat ganti chip; jeda hanya untuk mengetik", async () => {
    vi.useFakeTimers();
    try {
      render(<CustomerTicketList now={NOW} />);
      await act(() => vi.advanceTimersByTimeAsync(5));
      expect(list.fn).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByRole("button", { name: "Selesai 2" }));
      await act(() => vi.advanceTimersByTimeAsync(5));
      expect(list.fn).toHaveBeenCalledTimes(2);

      const cari = screen.getByRole("searchbox", { name: "Cari tiket" });
      fireEvent.change(cari, { target: { value: "TC" } });
      await act(() => vi.advanceTimersByTimeAsync(100));
      fireEvent.change(cari, { target: { value: "TCK" } });
      await act(() => vi.advanceTimersByTimeAsync(200));
      expect(list.fn).toHaveBeenCalledTimes(2);
      await act(() => vi.advanceTimersByTimeAsync(100));
      expect(list.fn).toHaveBeenCalledTimes(3);
      expect(list.fn).toHaveBeenLastCalledWith({ stage: "selesai", q: "TCK", page: 1, ...NO_FILTER });
    } finally {
      vi.useRealTimers();
    }
  });

  it("tanpa tiket menampilkan pesan ramah", async () => {
    list.fn.mockResolvedValue(page([], { stage_counts: { berjalan: 0, selesai: 0, semua: 0 } }));
    render(<CustomerTicketList now={NOW} />);

    expect(await screen.findByText("Belum ada tiket.")).toBeTruthy();
  });

  it("paginasi: tombol berikutnya memuat halaman 2", async () => {
    list.fn.mockResolvedValue(page([row], { last_page: 2 }));
    render(<CustomerTicketList now={NOW} />);
    await screen.findByText("Koneksi putus");

    expect(screen.getByText("Halaman 1 dari 2")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Berikutnya" }));

    await waitFor(() => expect(list.fn).toHaveBeenLastCalledWith({ stage: "berjalan", q: "", page: 2, ...NO_FILTER }));
  });

  it("filter waktu, kategori, dan prioritas; tahun datang dari server", async () => {
    render(<CustomerTicketList now={NOW} />);
    await screen.findByText("Koneksi putus");
    const options = (name: string) => Array.from((screen.getByLabelText(name) as HTMLSelectElement).options).map((o) => o.text);
    expect(options("Waktu")).toEqual(["Semua waktu", "7 hari terakhir", "30 hari terakhir", "3 bulan terakhir", "6 bulan terakhir", "Tahun 2027", "Tahun 2026"]);
    expect(options("Prioritas")).toEqual(["Semua prioritas", "Tinggi", "Normal", "Rendah"]);
    expect(options("Kategori")[0]).toBe("Semua kategori");
    expect(screen.queryByRole("button", { name: "Reset filter" })).toBeNull();

    fireEvent.change(screen.getByLabelText("Waktu"), { target: { value: "y2026" } });
    fireEvent.change(screen.getByLabelText("Kategori"), { target: { value: "Bug" } });
    fireEvent.change(screen.getByLabelText("Prioritas"), { target: { value: "high" } });
    await waitFor(() =>
      expect(list.fn).toHaveBeenLastCalledWith({ stage: "berjalan", q: "", page: 1, period: "y2026", priority: "high", category: "Bug" }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Reset filter" }));
    await waitFor(() => expect(list.fn).toHaveBeenLastCalledWith({ stage: "berjalan", q: "", page: 1, ...NO_FILTER }));
  });

  it("hasil saringan kosong tidak disebut belum ada tiket", async () => {
    render(<CustomerTicketList now={NOW} />);
    await screen.findByText("Koneksi putus");
    list.fn.mockResolvedValue(page([]));

    fireEvent.change(screen.getByLabelText("Kategori"), { target: { value: "Bug" } });

    expect(await screen.findByText("Tidak ada tiket yang cocok.")).toBeTruthy();
  });

  it("pilihan waktu diterjemahkan ke parameter server: hari atau tahun, tidak pernah keduanya", () => {
    const q = (period: string) => customerTicketQuery({ stage: "semua", q: "", page: 1, ...NO_FILTER, period });
    expect(q("")).toBe("page=1&per_page=20");
    expect(q("d90")).toBe("page=1&per_page=20&days=90");
    expect(q("y2026")).toBe("page=1&per_page=20&year=2026");
  });
});
