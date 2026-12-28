import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const api = vi.hoisted(() => ({
  getOrganizations: vi.fn(),
  getInventoryItemsByOrg: vi.fn(),
  createInventoryItem: vi.fn(),
  deleteInventoryItem: vi.fn(),
  getMasterProducts: vi.fn(),
}));
vi.mock("@/lib/organizations", () => ({ getOrganizations: api.getOrganizations }));
vi.mock("@/lib/inventory-items", () => api);

import ProductTypesPage from "./page";

const produk = (id: number, organization_id: number, name: string, is_active = true) => ({
  id,
  organization_id,
  name,
  product_type: "software",
  is_active,
});
const ORACLE = produk(71, 4, "Oracle Database");
const TIBERO = produk(72, 4, "Tibero", false);
const SATI = produk(81, 5, "SATI");

beforeEach(() => {
  vi.resetAllMocks();
  api.getOrganizations.mockResolvedValue([
    { id: 4, name: "PT Sinar Niaga" },
    { id: 5, name: "PT Maju Jaya" },
  ]);
  api.getMasterProducts.mockResolvedValue({
    data: [
      { id: 1, name: "Katalog A", product_type: "software", is_active: true },
      { id: 2, name: "Katalog B", product_type: "software", is_active: false },
    ],
  });
  api.getInventoryItemsByOrg.mockImplementation((orgId: number) =>
    Promise.resolve({ data: orgId === 4 ? [ORACLE, TIBERO] : [SATI] })
  );
  api.createInventoryItem.mockResolvedValue({});
  api.deleteInventoryItem.mockResolvedValue(null);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const TAMBAH = "Tambah produk ke organisasi";
const tombolTambah = () => screen.getByRole("button", { name: TAMBAH }) as HTMLButtonElement;

async function bukaHalaman() {
  render(<ProductTypesPage />);
  await screen.findByText("Oracle Database");
}

async function bukaPanel() {
  await bukaHalaman();
  fireEvent.click(tombolTambah());
  return screen.getByRole("dialog", { name: TAMBAH });
}

const tombolSimpan = (panel: HTMLElement) => within(panel).getByRole("button", { name: "Simpan" }) as HTMLButtonElement;
const pilihan = (panel: HTMLElement) => within(panel).getByLabelText("Produk") as HTMLSelectElement;
function pilihDanSimpan(panel: HTMLElement) {
  fireEvent.change(pilihan(panel), { target: { value: "1" } });
  fireEvent.click(tombolSimpan(panel));
}

describe("/admin/product-types: daftar dulu", () => {
  it("menampilkan daftar organisasi pertama tanpa formulir saat dibuka", async () => {
    await bukaHalaman();
    expect(screen.getByRole("heading", { level: 1, name: "Produk organisasi" })).toBeTruthy();
    expect(screen.getByText("Produk yang dipakai tiap organisasi.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(api.getInventoryItemsByOrg.mock.calls).toEqual([[4]]);
    const [oracle, tibero] = screen.getAllByRole("listitem");
    expect(within(oracle).getByText("Aktif")).toBeTruthy();
    expect(within(oracle).getByText("Jenis: software")).toBeTruthy();
    expect(within(tibero).getByText("Nonaktif")).toBeTruthy();
  });

  it("jenis kosong: baris Jenis tidak ditampilkan", async () => {
    api.getInventoryItemsByOrg.mockResolvedValue({ data: [ORACLE, { ...TIBERO, product_type: null }] });
    await bukaHalaman();
    const [oracle, tibero] = screen.getAllByRole("listitem");
    expect(within(oracle).getByText("Jenis: software")).toBeTruthy();
    expect(tibero.textContent).not.toMatch(/Jenis|null/);
  });

  it("tidak memuat teks Inggris atau ID teknis, juga saat panel terbuka", async () => {
    await bukaPanel();
    expect(document.body.textContent).not.toMatch(
      /[Mm]aster|Inventory|[Aa]ssign|Organization|Select|List|Item|item|Delete|Save|Cancel|Loading|Active|Inactive|Type|ID/
    );
    expect(document.querySelector('[aria-label="Delete"]')).toBeNull();
  });

  it("saringan Organisasi memuat produk organisasi yang dipilih", async () => {
    await bukaHalaman();
    fireEvent.change(screen.getByLabelText("Organisasi"), { target: { value: "5" } });
    expect(screen.queryByText("Oracle Database")).toBeNull();
    expect(await screen.findByText("SATI")).toBeTruthy();
    expect(api.getInventoryItemsByOrg).toHaveBeenLastCalledWith(5);
  });

  it("jawaban organisasi sebelumnya yang datang terlambat tidak menimpa daftar", async () => {
    let terlambat: (json: unknown) => void = () => {};
    api.getInventoryItemsByOrg.mockImplementation((orgId: number) =>
      orgId === 4 ? new Promise((resolve) => (terlambat = resolve)) : Promise.resolve({ data: [SATI] })
    );
    render(<ProductTypesPage />);
    fireEvent.change(await screen.findByLabelText("Organisasi"), { target: { value: "5" } });
    await screen.findByText("SATI");
    await waitFor(async () => terlambat({ data: [ORACLE] }));
    expect(screen.queryByText("Oracle Database")).toBeNull();
    expect(screen.getByText("SATI")).toBeTruthy();
  });

  it("membedakan sedang memuat, kosong, dan gagal dimuat", async () => {
    api.getInventoryItemsByOrg.mockResolvedValueOnce({ data: [] });
    render(<ProductTypesPage />);
    expect(screen.getByText("Memuat…")).toBeTruthy();
    expect(await screen.findByText("Belum ada produk di organisasi ini. Tambah produk pertama.")).toBeTruthy();
    cleanup();

    api.getInventoryItemsByOrg.mockRejectedValueOnce(new Error("Server sedang bermasalah."));
    render(<ProductTypesPage />);
    expect((await screen.findByRole("alert")).textContent).toBe("Server sedang bermasalah.");
    expect(screen.queryByText(/Belum ada produk/)).toBeNull();
  });

  it("tanpa organisasi: tombol Tambah nonaktif dengan keterangan", async () => {
    api.getOrganizations.mockResolvedValue([]);
    render(<ProductTypesPage />);
    expect(await screen.findByText("Pilih organisasi dulu.")).toBeTruthy();
    expect(tombolTambah().disabled).toBe(true);
    expect(screen.getByText(/Belum ada organisasi/)).toBeTruthy();
  });

  it("daftar organisasi gagal dimuat: pesan gagal dan Muat ulang, bukan 'Pilih organisasi dulu.'", async () => {
    api.getOrganizations.mockRejectedValueOnce(new Error("Server sedang bermasalah."));
    render(<ProductTypesPage />);
    expect((await screen.findByRole("alert")).textContent).toBe("Server sedang bermasalah.");
    expect(screen.queryByText("Pilih organisasi dulu.")).toBeNull();
    expect(screen.queryByText(/Belum ada organisasi/)).toBeNull();
    expect(screen.getByText("Daftar produk belum bisa ditampilkan.")).toBeTruthy();
    expect(tombolTambah().disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
    expect(await screen.findByText("Oracle Database")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button", { name: "Muat ulang" })).toBeNull();
    expect(tombolTambah().disabled).toBe(false);
  });
});

describe("/admin/product-types: panel Tambah produk ke organisasi", () => {
  it("hanya menawarkan produk aktif, dan Simpan nonaktif sebelum memilih", async () => {
    const panel = await bukaPanel();
    expect(within(panel).getByText("PT Sinar Niaga")).toBeTruthy();
    expect(Array.from(pilihan(panel).options).map((o) => o.textContent)).toEqual(["Pilih produk", "Katalog A"]);
    expect(tombolSimpan(panel).disabled).toBe(true);
  });

  it("simpan berhasil: payload tetap, panel tertutup, formulir kosong, daftar dimuat ulang", async () => {
    const panel = await bukaPanel();
    fireEvent.click(within(panel).getByRole("checkbox", { name: "Aktif" }));
    pilihDanSimpan(panel);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.createInventoryItem.mock.calls).toEqual([[4, { master_product_id: 1, is_active: false }]]);
    expect(api.getInventoryItemsByOrg.mock.calls).toEqual([[4], [4]]);
    expect(screen.getByRole("status").textContent).toBe("Katalog A berhasil ditambahkan ke PT Sinar Niaga.");

    fireEvent.click(tombolTambah());
    const baru = screen.getByRole("dialog");
    expect(pilihan(baru).value).toBe("");
    expect((within(baru).getByRole("checkbox", { name: "Aktif" }) as HTMLInputElement).checked).toBe(true);
  });

  it("nilai bawaan is_active adalah true", async () => {
    pilihDanSimpan(await bukaPanel());
    await waitFor(() => expect(api.createInventoryItem).toHaveBeenCalledWith(4, { master_product_id: 1, is_active: true }));
  });

  it("simpan gagal: panel tetap terbuka, pesan di dalam panel, pilihan tidak hilang", async () => {
    api.createInventoryItem.mockRejectedValue(new Error("Produk sudah ada di organisasi ini"));
    const panel = await bukaPanel();
    pilihDanSimpan(panel);
    expect((await within(panel).findByRole("alert")).textContent).toBe("Produk sudah ada di organisasi ini");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(pilihan(panel).value).toBe("1");
  });

  it("panel tidak bisa ditutup selama menyimpan", async () => {
    let tolak: (e: Error) => void = () => {};
    api.createInventoryItem.mockReturnValue(new Promise((_, reject) => (tolak = reject)));
    const panel = await bukaPanel();
    pilihDanSimpan(panel);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeTruthy();
    tolak(new Error("Gagal."));
    expect((await within(panel).findByRole("alert")).textContent).toBe("Gagal.");
  });

  it("sudah tersimpan tetapi daftar gagal dimuat ulang: panel tetap tertutup, galat di halaman", async () => {
    const panel = await bukaPanel();
    api.getInventoryItemsByOrg.mockRejectedValue(new Error("Server sedang bermasalah."));
    pilihDanSimpan(panel);
    expect((await screen.findByRole("alert")).textContent).toBe("Server sedang bermasalah.");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Oracle Database")).toBeTruthy();
  });
});

describe("/admin/product-types: daftar terpotong", () => {
  it("ditulis apa adanya, di daftar dan di pilihan produk", async () => {
    api.getInventoryItemsByOrg.mockResolvedValue({ data: [ORACLE, TIBERO], truncated: true });
    api.getMasterProducts.mockResolvedValue({
      data: [{ id: 1, name: "Katalog A", product_type: "software", is_active: true }],
      truncated: true,
    });
    const panel = await bukaPanel();
    expect(screen.getByText("Menampilkan 2 pertama.")).toBeTruthy();
    expect(within(panel).getByText("Menampilkan 1 pertama.")).toBeTruthy();
  });
});

describe("/admin/product-types: hapus", () => {
  it("meminta konfirmasi dulu, lalu memanggil API dan memuat ulang", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await bukaHalaman();
    const hapus = screen.getByRole("button", { name: "Hapus Tibero" });
    fireEvent.click(hapus);
    expect(confirm).toHaveBeenCalledWith("Hapus Tibero dari PT Sinar Niaga? Tindakan ini tidak bisa dibatalkan. Produk yang masih dipakai tiket tidak bisa dihapus.");
    expect(api.deleteInventoryItem).not.toHaveBeenCalled();

    confirm.mockReturnValue(true);
    fireEvent.click(hapus);
    await waitFor(() => expect(api.getInventoryItemsByOrg).toHaveBeenCalledTimes(2));
    expect(api.deleteInventoryItem).toHaveBeenCalledWith(72);
  });

  it("ditolak server: pesannya tampil di halaman, daftar tetap ada", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    api.deleteInventoryItem.mockRejectedValue(new Error("Masih dipakai di tiket."));
    await bukaHalaman();
    fireEvent.click(screen.getByRole("button", { name: "Hapus Oracle Database" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Masih dipakai di tiket.");
    expect(screen.getByText("Oracle Database")).toBeTruthy();
  });
});
