import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const { apiFetch, push } = vi.hoisted(() => ({ apiFetch: vi.fn(), push: vi.fn() }));
vi.mock("@/lib/api", () => ({ apiFetch }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), useParams: () => ({ id: "4" }) }));
vi.mock("@/components/portal/RichTextEditor", () => ({
  default: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <textarea aria-label="editor" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

import AdminEditAnnouncementPage from "./page";

const DATA = {
  id: 4, scope: "product", product_id: 60, title: "Pemeliharaan", body_html: "<p>Malam</p>",
  starts_at: "2026-12-30 00:00:00", ends_at: "2027-01-02 23:59:59", published_at: null,
};
let ambil: () => Promise<unknown>;
let ubah: () => Promise<unknown>;
beforeEach(() => {
  vi.resetAllMocks();
  ambil = async () => DATA;
  ubah = async () => ({ message: "OK" });
  apiFetch.mockImplementation(async (path: string, init?: RequestInit) => {
    if (init?.method) return ubah();
    if (path.startsWith("/admin/master-products")) {
      const page = path.includes("page=2") ? 2 : 1;
      return { data: [page === 1 ? { id: 9, name: "Oracle" } : { id: 60, name: "Zabbix" }], current_page: page, last_page: 2 };
    }
    return ambil();
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const isian = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const simpan = () => fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
const terkirim = () => apiFetch.mock.calls.filter((c) => c[1]?.method === "PUT").map((c) => [c[0], JSON.parse(c[1].body as string)]);

async function buka() {
  render(<AdminEditAnnouncementPage />);
  await screen.findByLabelText("Judul");
}

describe("/admin/announcements/[id]/edit", () => {
  it("memakai teks Indonesia, tanpa ID, dan memilih produk dari halaman kedua", async () => {
    await buka();
    expect(screen.getByRole("heading", { level: 1, name: "Ubah pengumuman" })).toBeTruthy();
    expect(isian("Untuk siapa").value).toBe("60");
    expect(isian("Mulai tampil").value).toBe("2026-12-30");
    expect(isian("Berakhir").value).toBe("2027-01-02");
    expect(screen.getByText("Tampil mulai pukul 07.00 WIB pada tanggal mulai sampai pukul 06.59 WIB sehari setelah tanggal berakhir. Bila hanya tanggal mulai yang diisi, pengumuman berakhir 7 hari setelahnya. Bila keduanya kosong, pengumuman tampil terus.")).toBeTruthy();
    expect(screen.getByText(/hanya muncul untuk customer yang kontraknya aktif/)).toBeTruthy();
    expect(screen.getByText("Pratinjau")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Announcement|ID:|Back|Target|Global|Title|Starts|Ends|Body|HTML|Delete|Save|Preview/);
    expect(screen.getByRole("button", { name: "Simpan" }).className).toContain("bg-[var(--k-petrol");
  });

  it("Simpan mengirim payload yang sama seperti sebelumnya", async () => {
    await buka();
    simpan();
    await waitFor(() => expect(push).toHaveBeenCalledWith("/admin/announcements"));
    expect(terkirim()).toEqual([
      [
        "/admin/announcements/4",
        { title: "Pemeliharaan", body_html: "<p>Malam</p>", scope: "product", product_id: 60, starts_at: "2026-12-30", ends_at: "2027-01-02" },
      ],
    ]);
  });

  it("tanggal tanpa jam: diambil apa adanya dari server, yang diubah terkirim sebagai YYYY-MM-DD", async () => {
    ambil = async () => ({ ...DATA, starts_at: null, ends_at: "2026-12-31T23:59:59.000000Z" });
    await buka();
    expect([isian("Mulai tampil").type, isian("Berakhir").type]).toEqual(["date", "date"]);
    expect(isian("Mulai tampil").value).toBe("");
    // Zona waktu tidak dipakai: di WIB jam ini sudah 1 Januari, tanggal di layar tetap 31 Desember.
    expect(isian("Berakhir").value).toBe("2026-12-31");
    fireEvent.change(isian("Mulai tampil"), { target: { value: "2026-12-29" } });
    simpan();
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(terkirim()[0][1]).toMatchObject({ starts_at: "2026-12-29", ends_at: "2026-12-31" });
  });

  it("untuk semua customer tanpa tanggal: scope global dan tanggal null", async () => {
    await buka();
    fireEvent.change(isian("Untuk siapa"), { target: { value: "" } });
    fireEvent.change(isian("Mulai tampil"), { target: { value: "" } });
    fireEvent.change(isian("Berakhir"), { target: { value: "" } });
    simpan();
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(terkirim()[0][1]).toEqual({ title: "Pemeliharaan", body_html: "<p>Malam</p>", scope: "global", starts_at: null, ends_at: null });
  });

  it("gagal menyimpan: pesan tampil dan isian tidak hilang", async () => {
    ubah = () => Promise.reject(new Error("Server sedang bermasalah."));
    await buka();
    fireEvent.change(isian("Judul"), { target: { value: "Judul baru" } });
    simpan();
    expect((await screen.findByRole("alert")).textContent).toBe("Server sedang bermasalah.");
    expect(isian("Judul").value).toBe("Judul baru");
    expect(push).not.toHaveBeenCalled();
  });

  it("Hapus menghapus setelah konfirmasi", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await buka();
    fireEvent.click(screen.getByRole("button", { name: "Hapus" }));
    expect(confirm).toHaveBeenCalledWith("Hapus Pemeliharaan? Tindakan ini tidak bisa dibatalkan.");
    expect(apiFetch).not.toHaveBeenCalledWith("/admin/announcements/4", { method: "DELETE" });
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Hapus" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/admin/announcements"));
    expect(apiFetch).toHaveBeenCalledWith("/admin/announcements/4", { method: "DELETE" });
  });

  it("gagal dimuat: formulir kosong tidak ditampilkan, bisa dimuat ulang", async () => {
    ambil = () => Promise.reject(new Error("Pengumuman tidak ditemukan."));
    render(<AdminEditAnnouncementPage />);
    expect(screen.getByText("Memuat…")).toBeTruthy();
    expect((await screen.findByRole("alert")).textContent).toBe("Pengumuman tidak ditemukan.");
    expect(screen.queryByLabelText("Judul")).toBeNull();
    ambil = async () => DATA;
    fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
    expect(await screen.findByLabelText("Judul")).toBeTruthy();
  });
});
