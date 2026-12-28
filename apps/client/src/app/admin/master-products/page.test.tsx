import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const api = vi.hoisted(() => ({
  getMasterProducts: vi.fn(),
  createMasterProduct: vi.fn(),
  updateMasterProduct: vi.fn(),
  deleteMasterProduct: vi.fn(),
  getTeamGroups: vi.fn(),
}));
vi.mock("@/lib/inventory-items", () => api);
vi.mock("@/lib/organization-teams", () => ({ getTeamGroups: api.getTeamGroups }));

import MasterProductsPage from "./page";

const SATI = { id: 7, name: "SATI", product_type: "software", is_active: true, is_internal_product: false, team_group_id: 2 };
const TIBERO = { id: 8, name: "Tibero", product_type: "software", is_active: false, is_internal_product: true, team_group_id: null };

beforeEach(() => {
  vi.resetAllMocks();
  api.getMasterProducts.mockResolvedValue({ data: [SATI, TIBERO] });
  api.getTeamGroups.mockResolvedValue([
    { id: 2, name: "Tim RND", is_active: true },
    { id: 3, name: "Tim Database", is_active: true },
    { id: 4, name: "Tim Lama", is_active: false },
  ]);
  api.createMasterProduct.mockResolvedValue({});
  api.updateMasterProduct.mockResolvedValue({});
  api.deleteMasterProduct.mockResolvedValue(null);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function bukaHalaman() {
  render(<MasterProductsPage />);
  await screen.findByText("SATI");
  await screen.findAllByRole("option", { name: "Tim Database" });
}

async function bukaPanel() {
  await bukaHalaman();
  fireEvent.click(screen.getByRole("button", { name: "Tambah produk" }));
  return screen.getByRole("dialog", { name: "Tambah produk" });
}

const nama = (panel: HTMLElement) => within(panel).getByLabelText("Nama produk") as HTMLInputElement;
const tombolSimpan = (panel: HTMLElement) => within(panel).getByRole("button", { name: "Simpan" }) as HTMLButtonElement;
function isiDanSimpan(panel: HTMLElement, value: string) {
  fireEvent.change(nama(panel), { target: { value } });
  fireEvent.click(tombolSimpan(panel));
}

describe("/admin/master-products: daftar dulu", () => {
  it("menampilkan daftar tanpa formulir saat dibuka", async () => {
    await bukaHalaman();
    expect(screen.getByRole("heading", { level: 1, name: "Katalog produk" })).toBeTruthy();
    expect(screen.getByText("Daftar produk yang bisa dipakai semua organisasi.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByLabelText("Nama produk")).toBeNull();
    const [sati, tibero] = screen.getAllByRole("listitem");
    expect(within(sati).getByText("Aktif")).toBeTruthy();
    expect(within(sati).getByText("Jenis: software")).toBeTruthy();
    expect(within(tibero).getByText("Nonaktif")).toBeTruthy();
  });

  it("jenis kosong: baris Jenis tidak ditampilkan", async () => {
    api.getMasterProducts.mockResolvedValue({ data: [SATI, { ...TIBERO, product_type: null }] });
    await bukaHalaman();
    const [sati, tibero] = screen.getAllByRole("listitem");
    expect(within(sati).getByText("Jenis: software")).toBeTruthy();
    expect(tibero.textContent).not.toMatch(/Jenis|null/);
  });

  it("tidak memuat teks Inggris atau istilah teknis, juga saat panel terbuka", async () => {
    await bukaPanel();
    expect(document.body.textContent).not.toMatch(
      /[Mm]aster|Product|List|Delete|Save|Cancel|Loading|Active|Inactive|Enable|Disable|Type|Team|PIC|diset/
    );
    expect(document.querySelector('[aria-label="Delete"]')).toBeNull();
  });

  it("membedakan sedang memuat, kosong, dan gagal dimuat", async () => {
    api.getMasterProducts.mockResolvedValueOnce({ data: [] });
    render(<MasterProductsPage />);
    expect(screen.getByText("Memuat…")).toBeTruthy();
    expect(await screen.findByText("Belum ada produk. Tambah produk pertama.")).toBeTruthy();
    cleanup();

    api.getMasterProducts.mockRejectedValueOnce(new Error("Server sedang bermasalah."));
    render(<MasterProductsPage />);
    expect((await screen.findByRole("alert")).textContent).toBe("Server sedang bermasalah.");
    expect(screen.queryByText(/Belum ada produk/)).toBeNull();
  });
});

describe("/admin/master-products: daftar terpotong", () => {
  it("ditulis apa adanya", async () => {
    api.getMasterProducts.mockResolvedValue({ data: [SATI, TIBERO], truncated: true });
    await bukaHalaman();
    expect(screen.getByText("Menampilkan 2 pertama.")).toBeTruthy();
  });
});

describe("/admin/master-products: panel Tambah produk", () => {
  it("simpan berhasil: payload tetap, panel tertutup, formulir kosong, daftar dimuat ulang", async () => {
    const panel = await bukaPanel();
    expect(tombolSimpan(panel).disabled).toBe(true);
    isiDanSimpan(panel, "Oracle Database");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.createMasterProduct.mock.calls).toEqual([[{ name: "Oracle Database", product_type: "software", is_active: true }]]);
    await waitFor(() => expect(api.getMasterProducts).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("status").textContent).toBe("Oracle Database berhasil ditambahkan.");
    fireEvent.click(screen.getByRole("button", { name: "Tambah produk" }));
    expect(nama(screen.getByRole("dialog")).value).toBe("");
  });

  it("simpan gagal: panel tetap terbuka, pesan di dalam panel, isian tidak hilang", async () => {
    api.createMasterProduct.mockRejectedValue(new Error("Nama sudah dipakai."));
    const panel = await bukaPanel();
    isiDanSimpan(panel, "SATI");
    expect((await within(panel).findByRole("alert")).textContent).toBe("Nama sudah dipakai.");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(nama(panel).value).toBe("SATI");
  });

  it("panel tidak bisa ditutup selama menyimpan", async () => {
    let tolak: (e: Error) => void = () => {};
    api.createMasterProduct.mockReturnValue(new Promise((_, reject) => (tolak = reject)));
    const panel = await bukaPanel();
    isiDanSimpan(panel, "Oracle Database");
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeTruthy();
    tolak(new Error("Gagal."));
    expect((await within(panel).findByRole("alert")).textContent).toBe("Gagal.");
  });

  it("sudah tersimpan tetapi daftar gagal dimuat ulang: panel tetap tertutup, galat di halaman", async () => {
    const panel = await bukaPanel();
    api.getMasterProducts.mockRejectedValue(new Error("Server sedang bermasalah."));
    isiDanSimpan(panel, "Oracle Database");
    expect((await screen.findByRole("alert")).textContent).toBe("Server sedang bermasalah.");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("SATI")).toBeTruthy();
  });
});

describe("/admin/master-products: aksi baris", () => {
  it("mencentang 'Produk internal Viriya' menyimpan is_internal_product", async () => {
    await bukaHalaman();
    const box = screen.getAllByRole("checkbox", { name: /produk internal viriya/i })[0] as HTMLInputElement;
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    await waitFor(() => expect(api.updateMasterProduct).toHaveBeenCalledWith(7, { is_internal_product: true }));
    await waitFor(() => expect(api.getMasterProducts).toHaveBeenCalledTimes(2));
  });

  it("tim penanggung jawab: hanya tim aktif, tersimpan saat dipilih, bisa dikosongkan", async () => {
    await bukaHalaman();
    const pilihan = screen.getByLabelText("Tim penanggung jawab SATI") as HTMLSelectElement;
    expect(pilihan.value).toBe("2");
    expect(Array.from(pilihan.options).map((o) => o.textContent)).toEqual(["Belum dipilih", "Tim RND", "Tim Database"]);
    fireEvent.change(pilihan, { target: { value: "3" } });
    await waitFor(() => expect(api.updateMasterProduct).toHaveBeenLastCalledWith(7, { team_group_id: 3 }));
    await waitFor(() => expect(pilihan.disabled).toBe(false));
    fireEvent.change(pilihan, { target: { value: "" } });
    await waitFor(() => expect(api.updateMasterProduct).toHaveBeenLastCalledWith(7, { team_group_id: null }));
  });

  it("Nonaktifkan dan Aktifkan membalik is_active", async () => {
    await bukaHalaman();
    fireEvent.click(screen.getByRole("button", { name: "Nonaktifkan SATI" }));
    fireEvent.click(screen.getByRole("button", { name: "Aktifkan Tibero" }));
    await waitFor(() =>
      expect(api.updateMasterProduct.mock.calls).toEqual([
        [7, { is_active: false }],
        [8, { is_active: true }],
      ])
    );
  });

  it("aksi baris gagal: pesan tampil di halaman dan daftar tetap ada", async () => {
    api.updateMasterProduct.mockRejectedValue(new Error("Tidak bisa disimpan."));
    await bukaHalaman();
    fireEvent.click(screen.getByRole("button", { name: "Nonaktifkan SATI" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Tidak bisa disimpan.");
    expect(screen.getByText("SATI")).toBeTruthy();
  });

  it("Hapus meminta konfirmasi dulu dan menyebut data yang ikut terhapus", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await bukaHalaman();
    const hapus = screen.getByRole("button", { name: "Hapus Tibero" });
    fireEvent.click(hapus);
    expect(confirm).toHaveBeenCalledWith(
      "Hapus Tibero? Tindakan ini tidak bisa dibatalkan. Dokumen AI dan penugasan peninjau artikel untuk produk ini ikut terhapus. Produk ini di daftar organisasi tetap ada, tetapi tiketnya tidak lagi diarahkan ke tim penanggung jawabnya. Produk yang masih dipakai artikel atau pengumuman tidak bisa dihapus."
    );
    expect(api.deleteMasterProduct).not.toHaveBeenCalled();

    confirm.mockReturnValue(true);
    fireEvent.click(hapus);
    await waitFor(() => expect(api.getMasterProducts).toHaveBeenCalledTimes(2));
    expect(api.deleteMasterProduct).toHaveBeenCalledWith(8);
  });
});
