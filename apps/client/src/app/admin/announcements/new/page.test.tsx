import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const { apiFetch, push } = vi.hoisted(() => ({ apiFetch: vi.fn(), push: vi.fn() }));
vi.mock("@/lib/api", () => ({ apiFetch }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/components/portal/RichTextEditor", () => ({
  default: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <textarea aria-label="editor" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

import AdminCreateAnnouncementPage from "./page";

let simpan: () => Promise<unknown>;
let produk: (page: number) => Promise<unknown>;
beforeEach(() => {
  vi.resetAllMocks();
  simpan = async () => ({ id: 1 });
  produk = async (page) => ({ data: [page === 1 ? { id: 9, name: "Oracle" } : { id: 60, name: "Zabbix" }], current_page: page, last_page: 2 });
  apiFetch.mockImplementation((path: string, init?: RequestInit) =>
    init?.method === "POST" ? simpan() : produk(path.includes("page=2") ? 2 : 1)
  );
});
afterEach(cleanup);

const isi = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const terbitkan = () => fireEvent.click(screen.getByRole("button", { name: "Terbitkan" }));
const terkirim = () =>
  apiFetch.mock.calls.filter((c) => c[1]?.method === "POST").map((c) => [c[0], JSON.parse(c[1].body as string)]);

async function buka() {
  render(<AdminCreateAnnouncementPage />);
  await screen.findByRole("option", { name: "Zabbix" });
}

describe("/admin/announcements/new", () => {
  it("memakai teks Indonesia dan menjelaskan jam tayang serta siapa yang melihat", async () => {
    await buka();
    expect(screen.getByRole("heading", { level: 1, name: "Buat pengumuman" })).toBeTruthy();
    expect(screen.getByText("Pengumuman hanya muncul untuk customer yang kontraknya aktif. Staf Viriya tidak melihatnya.")).toBeTruthy();
    expect(
      screen.getByText(
        "Tampil mulai pukul 07.00 WIB pada tanggal mulai sampai pukul 06.59 WIB sehari setelah tanggal berakhir. Bila hanya tanggal mulai yang diisi, pengumuman berakhir 7 hari setelahnya. Bila keduanya kosong, pengumuman tampil terus."
      )
    ).toBeTruthy();
    expect(screen.getByRole("group", { name: "Isi" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "Semua customer" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Customer produk tertentu" })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Announcement|Publish|Back|Target|Global|Title|Starts|Ends|Body|HTML|starts_at|backend/);
    expect(screen.getByRole("button", { name: "Terbitkan" }).className).toContain("bg-[var(--k-petrol");
  });

  it("untuk semua customer: payload tetap (scope global, tanpa tanggal)", async () => {
    await buka();
    isi("Judul", "  Libur akhir tahun ");
    isi("editor", "<p>Tutup</p>");
    terbitkan();
    await waitFor(() => expect(push).toHaveBeenCalledWith("/admin/announcements"));
    expect(terkirim()).toEqual([["/admin/announcements", { title: "Libur akhir tahun", body_html: "<p>Tutup</p>", scope: "global" }]]);
  });

  it("untuk produk di halaman kedua: payload tetap (scope product, tanggal apa adanya)", async () => {
    await buka();
    isi("Untuk siapa", "60");
    isi("Judul", "Pemeliharaan");
    isi("editor", "<p>Malam</p>");
    isi("Mulai tampil", "2026-12-30");
    isi("Berakhir", "2027-01-02");
    terbitkan();
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(terkirim()).toEqual([
      [
        "/admin/announcements",
        { title: "Pemeliharaan", body_html: "<p>Malam</p>", scope: "product", product_id: 60, starts_at: "2026-12-30", ends_at: "2027-01-02" },
      ],
    ]);
  });

  it("validasi berbahasa Indonesia dan tidak mengirim apa pun", async () => {
    await buka();
    terbitkan();
    expect(screen.getByRole("alert").textContent).toBe("Judul wajib diisi.");
    isi("Judul", "A");
    terbitkan();
    expect(screen.getByRole("alert").textContent).toBe("Isi pengumuman wajib diisi.");
    isi("editor", "<p>B</p>");
    isi("Mulai tampil", "2026-12-30");
    isi("Berakhir", "2026-12-29");
    terbitkan();
    expect(screen.getByRole("alert").textContent).toBe("Tanggal berakhir tidak boleh sebelum tanggal mulai.");
    expect(terkirim()).toEqual([]);
  });

  it("gagal menyimpan: pesan tampil dan isian tidak hilang", async () => {
    simpan = () => Promise.reject(new Error("Server sedang bermasalah."));
    await buka();
    isi("Judul", "Libur");
    isi("editor", "<p>Tutup</p>");
    terbitkan();
    expect((await screen.findByRole("alert")).textContent).toBe("Server sedang bermasalah.");
    expect((screen.getByLabelText("Judul") as HTMLInputElement).value).toBe("Libur");
    expect(push).not.toHaveBeenCalled();
  });

  it("daftar produk gagal dimuat: diberi tahu, bukan diam", async () => {
    produk = () => Promise.reject(new Error("x"));
    render(<AdminCreateAnnouncementPage />);
    expect((await screen.findByRole("alert")).textContent).toBe("Daftar produk belum bisa dimuat. Muat ulang halaman ini untuk memilih produk.");
  });

  it("Kembali membuka daftar pengumuman", async () => {
    await buka();
    fireEvent.click(screen.getByRole("button", { name: "Kembali" }));
    expect(push).toHaveBeenCalledWith("/admin/announcements");
  });
});
