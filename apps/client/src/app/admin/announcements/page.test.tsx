import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const { apiFetch, replace } = vi.hoisted(() => ({ apiFetch: vi.fn(), replace: vi.fn() }));
vi.mock("@/lib/api", () => ({ apiFetch }));
const router = { replace };
const params = new URLSearchParams();
vi.mock("next/navigation", () => ({ useRouter: () => router, useSearchParams: () => params }));

import AdminAnnouncementsPage from "./page";

const LIBUR = {
  id: 4, scope: "global", product_id: null, product_name: null, title: "Libur akhir tahun", status: "published",
  starts_at: "2026-12-24 00:00:00", ends_at: "2027-01-02 23:59:59", published_at: "2026-12-20 03:00:00",
  created_at: "2026-12-20 03:00:00", updated_at: "2026-12-20 03:00:00",
};
const SERVER = { ...LIBUR, id: 5, scope: "product", product_id: 9, product_name: "Oracle", title: "Pemeliharaan server", starts_at: null, ends_at: null };

let daftar: () => Promise<unknown>;
const isiDaftar = (data: unknown[], lain = {}) => ({ data, current_page: 1, per_page: 20, total: data.length, last_page: 1, ...lain });
const dipanggil = (awal: string) => apiFetch.mock.calls.map((c) => String(c[0])).filter((p) => p.startsWith(awal));

beforeEach(() => {
  vi.resetAllMocks();
  daftar = async () => isiDaftar([LIBUR, SERVER], { total: 45, last_page: 3 });
  apiFetch.mockImplementation(async (path: string, init?: RequestInit) => {
    if (init?.method === "DELETE") return { message: "OK" };
    if (path.startsWith("/admin/master-products")) {
      const page = path.includes("page=2") ? 2 : 1;
      return { data: [page === 1 ? { id: 9, name: "Oracle" } : { id: 60, name: "Zabbix" }], current_page: page, last_page: 2 };
    }
    return daftar();
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function buka() {
  render(<AdminAnnouncementsPage />);
  await screen.findByText("Libur akhir tahun");
  await screen.findByRole("option", { name: "Zabbix" });
}

describe("/admin/announcements", () => {
  it("menampilkan judul, tombol buat, dan daftar berbahasa Indonesia", async () => {
    await buka();
    expect(screen.getByRole("heading", { level: 1, name: "Pengumuman" })).toBeTruthy();
    expect(screen.getByText("Pemberitahuan yang muncul saat customer membuka portal.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Buat pengumuman" }).getAttribute("href")).toBe("/admin/announcements/new");

    const [libur, server] = screen.getAllByRole("listitem");
    expect(within(libur).getByText("Semua customer")).toBeTruthy();
    expect(within(libur).getByText("Mulai").nextSibling?.textContent).toBe("24 Des 2026");
    expect(within(libur).getByText("Berakhir").nextSibling?.textContent).toBe("2 Jan 2027");
    expect(within(libur).getByRole("link", { name: "Ubah Libur akhir tahun" }).getAttribute("href")).toBe("/admin/announcements/4/edit");
    expect(within(server).getByText("Oracle")).toBeTruthy();
    expect(within(server).getByText("Mulai").nextSibling?.textContent).toBe("-");
  });

  it("tidak memuat teks Inggris lama", async () => {
    await buka();
    expect(document.body.textContent).not.toMatch(
      /Announcement|Filter|Search|Scope|Global|Product|All|List|Window|Start|End|Edit|Delete|Refresh|Create|Prev|Next|Page|publish|Loading/
    );
  });

  it("pilihan produk memuat semua halaman, bukan 50 pertama", async () => {
    await buka();
    expect(dipanggil("/admin/master-products")).toEqual(["/admin/master-products?page=1", "/admin/master-products?page=2"]);
  });

  it("saringan mengirim nilai yang sama seperti sebelumnya", async () => {
    await buka();
    fireEvent.change(screen.getByLabelText("Cari"), { target: { value: "server" } });
    fireEvent.change(screen.getByLabelText("Untuk siapa"), { target: { value: "product" } });
    fireEvent.change(screen.getByLabelText("Produk"), { target: { value: "60" } });
    await waitFor(() =>
      expect(dipanggil("/admin/announcements").at(-1)).toBe("/admin/announcements?page=1&per_page=20&q=server&scope=product&product_id=60")
    );
    fireEvent.change(screen.getByLabelText("Untuk siapa"), { target: { value: "global" } });
    await waitFor(() => expect(dipanggil("/admin/announcements").at(-1)).toContain("scope=global"));
  });

  it("berpindah halaman, mengganti jumlah baris, dan memuat ulang", async () => {
    await buka();
    expect(screen.getByText("Halaman 1 dari 3 · 45 pengumuman")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Sebelumnya" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Berikutnya" }));
    await waitFor(() => expect(dipanggil("/admin/announcements").at(-1)).toBe("/admin/announcements?page=2&per_page=20"));

    const jumlah = await screen.findByLabelText("Baris per halaman");
    expect(jumlah.className).toContain("h-11");
    fireEvent.change(jumlah, { target: { value: "50" } });
    await waitFor(() => expect(dipanggil("/admin/announcements").at(-1)).toBe("/admin/announcements?page=1&per_page=50"));

    const sebelum = dipanggil("/admin/announcements").length;
    fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
    await waitFor(() => expect(dipanggil("/admin/announcements")).toHaveLength(sebelum + 1));
  });

  it("Hapus meminta konfirmasi, lalu menghapus dan memuat ulang daftar", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await buka();
    fireEvent.click(screen.getByRole("button", { name: "Hapus Libur akhir tahun" }));
    expect(confirm).toHaveBeenCalledWith("Hapus Libur akhir tahun? Tindakan ini tidak bisa dibatalkan.");
    expect(apiFetch).not.toHaveBeenCalledWith("/admin/announcements/4", { method: "DELETE" });

    confirm.mockReturnValue(true);
    const sebelum = dipanggil("/admin/announcements?").length;
    fireEvent.click(screen.getByRole("button", { name: "Hapus Libur akhir tahun" }));
    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith("/admin/announcements/4", { method: "DELETE" }));
    await waitFor(() => expect(dipanggil("/admin/announcements?")).toHaveLength(sebelum + 1));
  });

  it("gagal menghapus: pesan tampil di halaman dan daftar tetap ada", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    await buka();
    apiFetch.mockRejectedValueOnce(new Error("Tidak bisa dihapus."));
    fireEvent.click(screen.getByRole("button", { name: "Hapus Libur akhir tahun" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Tidak bisa dihapus.");
    expect(screen.getByText("Libur akhir tahun")).toBeTruthy();
  });

  it("membedakan sedang memuat, kosong, tidak ada yang cocok, dan gagal dimuat", async () => {
    daftar = async () => isiDaftar([]);
    render(<AdminAnnouncementsPage />);
    expect(screen.getByText("Memuat…")).toBeTruthy();
    expect(await screen.findByText("Belum ada pengumuman. Buat pengumuman pertama.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Cari"), { target: { value: "x" } });
    expect(await screen.findByText("Tidak ada pengumuman yang cocok dengan saringan ini.")).toBeTruthy();
    cleanup();

    daftar = () => Promise.reject(new Error("Server sedang bermasalah."));
    render(<AdminAnnouncementsPage />);
    expect((await screen.findByRole("alert")).textContent).toBe("Server sedang bermasalah.");
    expect(screen.getByText("Daftar pengumuman belum bisa ditampilkan.")).toBeTruthy();
    expect(screen.queryByText(/Belum ada pengumuman/)).toBeNull();
  });
});
