import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

type Call = { method: string; path: string; body?: unknown };
const calls: Call[] = [];
// Jawaban server per permintaan; tiap test boleh menggantinya.
let balas: (call: Call) => unknown;

vi.mock("@/lib/http-error", () => ({
  httpErrorMessage: () => "error",
  fetchOrExplain: vi.fn(async (url: string, init?: RequestInit) => {
    const call: Call = {
      method: init?.method ?? "GET",
      path: url.replace(/^https?:\/\/[^/]+/, ""),
      ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}),
    };
    calls.push(call);
    const body = await balas(call);
    return { ok: true, status: 200, json: async () => body } as unknown as Response;
  }),
}));

import TeamGroupsPage from "./page";

const RND = { id: 3, name: "RND", code: "rnd", handles_category: "Bug", is_active: true, is_internal_target: false };
const INFRA = { id: 4, name: "Infra", code: "infra", handles_category: null, is_active: false, is_internal_target: true };
const DBA = { id: 7, name: "DBA", code: "dba", handles_category: null, is_active: true, is_internal_target: false };

const bawaan = ({ path }: Call): unknown => {
  // Halaman memuat tim untuk organisasi pertama, jadi harus ada organisasi.
  if (path.startsWith("/api/admin/organizations")) return [{ id: 1, name: "Viriya" }, { id: 2, name: "PT Maju Jaya" }];
  return path.endsWith("organization_id=2") ? [DBA] : { data: [RND, INFRA] };
};
const gagalBila = (cocok: (c: Call) => boolean, pesan: string) => (c: Call) => {
  if (cocok(c)) throw new Error(pesan);
  return bawaan(c);
};

beforeEach(() => {
  calls.length = 0;
  balas = bawaan;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const muatTim = () => calls.filter((c) => c.method === "GET" && c.path.startsWith("/api/admin/team-groups")).map((c) => c.path);
const kirim = (method: string) => calls.filter((c) => c.method === method);
const tombolTambah = () => screen.getByRole("button", { name: "Tambah grup tim" }) as HTMLButtonElement;
const NAMA = "Nama grup tim *";
const KODE = "Kode *";
const KATEGORI = "Kategori tiket yang ditangani";

async function bukaHalaman() {
  render(<TeamGroupsPage />);
  await screen.findByText("RND");
}
async function bukaPanel() {
  await bukaHalaman();
  fireEvent.click(tombolTambah());
  return screen.getByRole("dialog", { name: "Tambah grup tim" });
}
function isi(panel: HTMLElement, label: string, value: string) {
  fireEvent.change(within(panel).getByLabelText(label), { target: { value } });
}
const nilai = (panel: HTMLElement) =>
  [NAMA, KODE, KATEGORI].map((k) => (within(panel).getByLabelText(k) as HTMLInputElement).value);
const simpan = (panel: HTMLElement) => fireEvent.click(within(panel).getByRole("button", { name: "Simpan" }));

describe("Grup tim: tim tujuan tiket internal", () => {
  it("mencentang 'Tim tujuan tiket internal' mengirim is_internal_target", async () => {
    await bukaHalaman();
    const [rnd, infra] = screen.getAllByRole("checkbox", { name: /tim tujuan tiket internal/i }) as HTMLInputElement[];
    expect([rnd.checked, infra.checked]).toEqual([false, true]);

    fireEvent.click(rnd);

    await waitFor(() => expect(muatTim()).toHaveLength(2));
    expect(kirim("PUT")).toEqual([
      { method: "PUT", path: "/api/admin/team-groups/3", body: { is_internal_target: true } },
    ]);
  });

  it("gagal menyimpan: galat tampil di halaman", async () => {
    balas = gagalBila((c) => c.method === "PUT", "Tidak bisa disimpan.");
    await bukaHalaman();
    fireEvent.click(screen.getAllByRole("checkbox")[0]);
    expect((await screen.findByRole("alert")).textContent).toBe("Tidak bisa disimpan.");
  });
});

describe("/admin/team-groups: daftar dulu", () => {
  it("menampilkan daftar tanpa formulir saat dibuka", async () => {
    await bukaHalaman();
    expect(screen.getByRole("heading", { level: 1, name: "Grup tim" })).toBeTruthy();
    expect(screen.getByText("Divisi dan kategori tiket yang ditanganinya.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByLabelText(NAMA)).toBeNull();
    expect(muatTim()).toEqual(["/api/admin/team-groups?organization_id=1"]);

    const [rnd, infra] = screen.getAllByRole("listitem");
    expect(within(rnd).getByText("rnd")).toBeTruthy();
    expect(within(rnd).getByText("Aktif")).toBeTruthy();
    expect(within(rnd).getByText("Menangani kategori Bug")).toBeTruthy();
    expect(within(infra).getByText("Nonaktif")).toBeTruthy();
    expect(within(infra).getByText("Tanpa kategori tiket")).toBeTruthy();
  });

  it("tidak memuat teks Inggris atau ID teknis, juga saat panel terbuka", async () => {
    await bukaPanel();
    expect(document.body.textContent).not.toMatch(
      /Team Group|Organization|Create|List|Name|Code|Handles|routing|Active|Inactive|Loading|Select|ID:/i
    );
    expect(document.querySelector('[aria-label="Delete"]')).toBeNull();
  });

  it("saringan Organisasi meminta daftar organisasi yang dipilih", async () => {
    await bukaHalaman();
    fireEvent.change(screen.getByLabelText("Organisasi"), { target: { value: "2" } });
    expect(await screen.findByText("DBA")).toBeTruthy();
    expect(screen.queryByText("RND")).toBeNull();
  });

  it("jawaban organisasi sebelumnya yang datang terlambat tidak menimpa daftar", async () => {
    let terlambat: (rows: unknown[]) => void = () => {};
    balas = (c) => (c.path.endsWith("organization_id=1") ? new Promise((resolve) => (terlambat = resolve)) : bawaan(c));
    render(<TeamGroupsPage />);
    const saringan = await screen.findByLabelText("Organisasi");
    await waitFor(() => expect(muatTim()).toHaveLength(1));
    fireEvent.change(saringan, { target: { value: "2" } });
    await screen.findByText("DBA");
    await waitFor(async () => terlambat([RND]));
    expect(screen.queryByText("RND")).toBeNull();
    expect(screen.getByText("DBA")).toBeTruthy();
  });

  it("membedakan sedang memuat, kosong, dan gagal dimuat", async () => {
    balas = (c) => (c.path.includes("team-groups") ? [] : bawaan(c));
    render(<TeamGroupsPage />);
    expect(screen.getByText("Memuat…")).toBeTruthy();
    expect(await screen.findByText("Belum ada grup tim. Tambah grup tim pertama.")).toBeTruthy();
    cleanup();

    balas = gagalBila((c) => c.path.includes("team-groups"), "Server sedang bermasalah.");
    render(<TeamGroupsPage />);
    expect((await screen.findByRole("alert")).textContent).toBe("Server sedang bermasalah.");
    expect(screen.queryByText(/Belum ada grup tim/)).toBeNull();
  });

  it("tanpa organisasi: tetap bisa menambah grup tim, dikirim tanpa organisasi", async () => {
    balas = (c) => (c.path.includes("organizations") ? [] : bawaan(c));
    render(<TeamGroupsPage />);
    await waitFor(() => expect(tombolTambah().disabled).toBe(false));
    fireEvent.click(tombolTambah());
    const panel = screen.getByRole("dialog");
    expect(within(panel).getByText("Belum ada organisasi yang dipilih, jadi grup tim ini disimpan tanpa organisasi.")).toBeTruthy();
    isi(panel, NAMA, "Apps");
    isi(panel, KODE, "apps");
    simpan(panel);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(kirim("POST")[0].body).toEqual({
      organization_id: null, name: "Apps", code: "apps", handles_category: null, is_active: true,
    });
  });
});

describe("/admin/team-groups: panel Tambah grup tim", () => {
  it("simpan berhasil: payload tetap, panel tertutup, formulir kosong, daftar dimuat ulang", async () => {
    const panel = await bukaPanel();
    expect(within(panel).getByText("Viriya")).toBeTruthy();
    isi(panel, NAMA, " Tim Aplikasi ");
    isi(panel, KODE, " apps-team ");
    isi(panel, KATEGORI, " Bug ");
    fireEvent.click(within(panel).getByLabelText("Aktif"));
    simpan(panel);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(kirim("POST")).toEqual([
      {
        method: "POST",
        path: "/api/admin/team-groups",
        body: { organization_id: 1, name: "Tim Aplikasi", code: "apps-team", handles_category: "Bug", is_active: false },
      },
    ]);
    await waitFor(() => expect(muatTim()).toHaveLength(2));
    expect(screen.getByRole("status").textContent).toBe("Tim Aplikasi berhasil ditambahkan.");

    fireEvent.click(tombolTambah());
    const lagi = screen.getByRole("dialog");
    expect(nilai(lagi)).toEqual(["", "", ""]);
    expect((within(lagi).getByLabelText("Aktif") as HTMLInputElement).checked).toBe(true);
  });

  it("nama atau kode kosong ditolak di dalam panel tanpa memanggil API", async () => {
    const panel = await bukaPanel();
    simpan(panel);
    expect(within(panel).getByRole("alert").textContent).toBe("Nama grup tim wajib diisi.");
    isi(panel, NAMA, "Apps");
    simpan(panel);
    expect(within(panel).getByRole("alert").textContent).toBe("Kode wajib diisi.");
    expect(kirim("POST")).toEqual([]);
  });

  it("simpan gagal: panel tetap terbuka, pesan di dalam panel, isian tidak hilang", async () => {
    balas = gagalBila((c) => c.method === "POST", "Kode sudah dipakai.");
    const panel = await bukaPanel();
    isi(panel, NAMA, "Apps");
    isi(panel, KODE, "rnd");
    isi(panel, KATEGORI, "Bug");
    simpan(panel);
    expect((await within(panel).findByRole("alert")).textContent).toBe("Kode sudah dipakai.");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(nilai(panel)).toEqual(["Apps", "rnd", "Bug"]);
  });

  it("panel tidak bisa ditutup selama menyimpan", async () => {
    let tolak: (e: Error) => void = () => {};
    balas = (c) => (c.method === "POST" ? new Promise((_, reject) => (tolak = reject)) : bawaan(c));
    const panel = await bukaPanel();
    isi(panel, NAMA, "Apps");
    isi(panel, KODE, "apps");
    simpan(panel);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeTruthy();
    tolak(new Error("Gagal."));
    expect((await within(panel).findByRole("alert")).textContent).toBe("Gagal.");
  });

  it("sudah tersimpan tetapi daftar gagal dimuat ulang: panel tetap tertutup, galat di halaman", async () => {
    const panel = await bukaPanel();
    balas = gagalBila((c) => c.method === "GET", "Server sedang bermasalah.");
    isi(panel, NAMA, "Apps");
    isi(panel, KODE, "apps");
    simpan(panel);
    expect((await screen.findByRole("alert")).textContent).toBe("Server sedang bermasalah.");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("RND")).toBeTruthy();
  });
});

describe("/admin/team-groups: aksi baris", () => {
  it("Hapus meminta konfirmasi dulu dan menyebut akibatnya", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await bukaHalaman();
    const hapus = screen.getByRole("button", { name: "Hapus Infra" });
    fireEvent.click(hapus);
    expect(confirm).toHaveBeenCalledWith(
      "Hapus Infra? Tindakan ini tidak bisa dibatalkan. Semua anggota dan organisasi terlepas dari grup tim ini, " +
        "tiketnya tidak lagi punya grup tim, dan tiket baru untuk produk yang ditanganinya tidak lagi mendapat PIC otomatis."
    );
    expect(kirim("DELETE")).toEqual([]);

    confirm.mockReturnValue(true);
    fireEvent.click(hapus);
    await waitFor(() => expect(screen.queryByText("Infra")).toBeNull());
    expect(kirim("DELETE")).toEqual([{ method: "DELETE", path: "/api/admin/team-groups/4" }]);
    expect(screen.getByText("RND")).toBeTruthy();
  });
});
