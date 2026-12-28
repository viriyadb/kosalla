import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const api = vi.hoisted(() => ({
  getOrganizations: vi.fn(),
  listBranches: vi.fn(),
  createBranch: vi.fn(),
  updateBranch: vi.fn(),
  deleteBranch: vi.fn(),
}));
vi.mock("@/lib/organizations", () => ({ getOrganizations: api.getOrganizations }));
vi.mock("@/lib/branches", () => api);

import BranchesPage from "./page";

const SURABAYA = {
  id: 21,
  organization_id: 4,
  name: "Cabang Surabaya",
  code: "SBY",
  address: "Jl. Basuki Rahmat 1",
  status: "active",
  locations_count: 3,
};
const MEDAN = { id: 22, organization_id: 4, name: "Cabang Medan", code: null, address: null, status: "inactive" };
const BANDUNG = { id: 31, organization_id: 5, name: "Cabang Bandung", code: null, address: null, status: "active" };

beforeEach(() => {
  vi.resetAllMocks();
  api.getOrganizations.mockResolvedValue([
    { id: 4, name: "PT Sinar Niaga" },
    { id: 5, name: "PT Maju Jaya" },
  ]);
  api.listBranches.mockImplementation((orgId: number) => Promise.resolve(orgId === 4 ? [SURABAYA, MEDAN] : [BANDUNG]));
  api.createBranch.mockResolvedValue({});
  api.updateBranch.mockResolvedValue({});
  api.deleteBranch.mockResolvedValue(null);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const tombolTambah = () => screen.getByRole("button", { name: "Tambah cabang" }) as HTMLButtonElement;
const NAMA = "Nama cabang *"; // kolom wajib bertanda bintang

async function bukaHalaman() {
  render(<BranchesPage />);
  await screen.findByText("Cabang Surabaya");
}

async function bukaPanel() {
  await bukaHalaman();
  fireEvent.click(tombolTambah());
  return screen.getByRole("dialog", { name: "Tambah cabang" });
}

function isi(panel: HTMLElement, label: string, value: string) {
  fireEvent.change(within(panel).getByLabelText(label), { target: { value } });
}
const simpan = (panel: HTMLElement) => fireEvent.click(within(panel).getByRole("button", { name: "Simpan" }));

describe("/admin/branches: daftar dulu", () => {
  it("menampilkan daftar organisasi pertama tanpa formulir saat dibuka", async () => {
    await bukaHalaman();
    expect(screen.getByRole("heading", { level: 1, name: "Cabang" })).toBeTruthy();
    expect(screen.getByText("Cabang milik tiap organisasi. Satu cabang menaungi beberapa lokasi.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByLabelText(NAMA)).toBeNull();
    expect(api.listBranches.mock.calls).toEqual([[4]]);

    const [surabaya, medan] = screen.getAllByRole("listitem");
    expect(within(surabaya).getByText("SBY")).toBeTruthy();
    expect(within(surabaya).getByText("Aktif")).toBeTruthy();
    expect(within(surabaya).getByText("3 lokasi · Jl. Basuki Rahmat 1")).toBeTruthy();
    expect(within(medan).getByText("Nonaktif")).toBeTruthy();
    expect(within(medan).getByText("0 lokasi")).toBeTruthy();
  });

  it("tidak memuat teks Inggris atau ID teknis, juga saat panel dan ubah-di-tempat terbuka", async () => {
    await bukaPanel();
    fireEvent.click(screen.getByRole("button", { name: "Ubah Cabang Medan" }));
    expect(document.body.textContent).not.toMatch(
      /Branch|Organization|Create|List|Edit|Delete|Save|Cancel|Loading|Select|active|Active|ID:/
    );
    expect(document.querySelector('[aria-label="Delete"]')).toBeNull();
  });

  it("saringan Organisasi memuat cabang organisasi yang dipilih", async () => {
    await bukaHalaman();
    fireEvent.change(screen.getByLabelText("Organisasi"), { target: { value: "5" } });
    expect(await screen.findByText("Cabang Bandung")).toBeTruthy();
    expect(screen.queryByText("Cabang Surabaya")).toBeNull();
    expect(api.listBranches).toHaveBeenLastCalledWith(5);
  });

  it("jawaban organisasi sebelumnya yang datang terlambat tidak menimpa daftar", async () => {
    let terlambat: (rows: unknown[]) => void = () => {};
    api.listBranches.mockImplementation((orgId: number) =>
      orgId === 4 ? new Promise((resolve) => (terlambat = resolve)) : Promise.resolve([BANDUNG])
    );
    render(<BranchesPage />);
    fireEvent.change(await screen.findByLabelText("Organisasi"), { target: { value: "5" } });
    await screen.findByText("Cabang Bandung");
    await waitFor(async () => terlambat([SURABAYA]));
    expect(screen.queryByText("Cabang Surabaya")).toBeNull();
    expect(screen.getByText("Cabang Bandung")).toBeTruthy();
  });

  it("membedakan sedang memuat, kosong, dan gagal dimuat", async () => {
    api.listBranches.mockResolvedValueOnce([]);
    render(<BranchesPage />);
    expect(screen.getByText("Memuat…")).toBeTruthy();
    expect(await screen.findByText("Belum ada cabang. Tambah cabang pertama.")).toBeTruthy();
    cleanup();

    api.listBranches.mockRejectedValueOnce(new Error("Server sedang bermasalah."));
    render(<BranchesPage />);
    expect((await screen.findByRole("alert")).textContent).toBe("Server sedang bermasalah.");
    expect(screen.queryByText(/Belum ada cabang/)).toBeNull();
  });

  it("tanpa organisasi: tombol Tambah nonaktif dengan keterangan", async () => {
    api.getOrganizations.mockResolvedValue([]);
    render(<BranchesPage />);
    expect(await screen.findByText("Pilih organisasi dulu.")).toBeTruthy();
    expect(tombolTambah().disabled).toBe(true);
    expect(screen.getByText(/Belum ada organisasi/)).toBeTruthy();
  });
});

describe("/admin/branches: panel Tambah cabang", () => {
  it("simpan berhasil: payload tetap, panel tertutup, formulir kosong, daftar dimuat ulang", async () => {
    const panel = await bukaPanel();
    expect(within(panel).getByText("PT Sinar Niaga")).toBeTruthy();
    isi(panel, NAMA, "  Cabang Solo ");
    isi(panel, "Kode (opsional)", " SOC ");
    isi(panel, "Alamat (opsional)", " Jl. Slamet Riyadi ");
    isi(panel, "Status", "inactive");
    simpan(panel);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.createBranch.mock.calls).toEqual([
      [4, { name: "Cabang Solo", code: "SOC", address: "Jl. Slamet Riyadi", status: "inactive" }],
    ]);
    expect(api.listBranches.mock.calls).toEqual([[4], [4]]);
    expect(screen.getByRole("status").textContent).toBe("Cabang Solo berhasil ditambahkan.");

    fireEvent.click(tombolTambah());
    const nilai = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;
    expect([nilai(NAMA), nilai("Kode (opsional)"), nilai("Alamat (opsional)"), nilai("Status")]).toEqual(["", "", "", "active"]);
  });

  it("isian opsional yang kosong tetap dikirim sebagai null", async () => {
    const panel = await bukaPanel();
    isi(panel, NAMA, "Cabang Solo");
    simpan(panel);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.createBranch).toHaveBeenCalledWith(4, { name: "Cabang Solo", code: null, address: null, status: "active" });
  });

  it("nama kosong ditolak di dalam panel tanpa memanggil API", async () => {
    const panel = await bukaPanel();
    simpan(panel);
    expect(within(panel).getByRole("alert").textContent).toBe("Nama cabang wajib diisi.");
    expect(api.createBranch).not.toHaveBeenCalled();
  });

  it("simpan gagal: panel tetap terbuka, pesan di dalam panel, isian tidak hilang", async () => {
    api.createBranch.mockRejectedValue(new Error("Kode sudah dipakai."));
    const panel = await bukaPanel();
    isi(panel, NAMA, "Cabang Solo");
    isi(panel, "Kode (opsional)", "SBY");
    simpan(panel);
    expect((await within(panel).findByRole("alert")).textContent).toBe("Kode sudah dipakai.");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect((within(panel).getByLabelText(NAMA) as HTMLInputElement).value).toBe("Cabang Solo");
    expect((within(panel).getByLabelText("Kode (opsional)") as HTMLInputElement).value).toBe("SBY");
  });

  it("panel tidak bisa ditutup selama menyimpan", async () => {
    let tolak: (e: Error) => void = () => {};
    api.createBranch.mockReturnValue(new Promise((_, reject) => (tolak = reject)));
    const panel = await bukaPanel();
    isi(panel, NAMA, "Cabang Solo");
    simpan(panel);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeTruthy();
    tolak(new Error("Gagal."));
    expect((await within(panel).findByRole("alert")).textContent).toBe("Gagal.");
  });

  it("sudah tersimpan tetapi daftar gagal dimuat ulang: panel tetap tertutup, galat di halaman", async () => {
    const panel = await bukaPanel();
    api.listBranches.mockRejectedValue(new Error("Server sedang bermasalah."));
    isi(panel, NAMA, "Cabang Solo");
    simpan(panel);
    expect((await screen.findByRole("alert")).textContent).toBe("Server sedang bermasalah.");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Cabang Surabaya")).toBeTruthy();
  });
});

describe("/admin/branches: aksi baris", () => {
  it("Ubah menyimpan semua kolom di tempat dengan payload yang sama", async () => {
    await bukaHalaman();
    fireEvent.click(screen.getByRole("button", { name: "Ubah Cabang Surabaya" }));
    const baris = screen.getAllByRole("listitem")[0];
    expect((within(baris).getByLabelText("Alamat") as HTMLInputElement).value).toBe("Jl. Basuki Rahmat 1");
    isi(baris, "Nama cabang", " Cabang Sidoarjo ");
    isi(baris, "Kode", "");
    isi(baris, "Status", "inactive");
    simpan(baris);
    await waitFor(() => expect(api.listBranches).toHaveBeenCalledTimes(2));
    expect(api.updateBranch.mock.calls).toEqual([
      [21, { name: "Cabang Sidoarjo", code: null, address: "Jl. Basuki Rahmat 1", status: "inactive" }],
    ]);
    expect(screen.queryByLabelText("Nama cabang")).toBeNull();
  });

  it("Ubah: nama kosong ditolak, Batal mengembalikan baris", async () => {
    await bukaHalaman();
    fireEvent.click(screen.getByRole("button", { name: "Ubah Cabang Surabaya" }));
    const baris = screen.getAllByRole("listitem")[0];
    isi(baris, "Nama cabang", " ");
    simpan(baris);
    expect(screen.getByRole("alert").textContent).toBe("Nama cabang wajib diisi.");
    fireEvent.click(within(baris).getByRole("button", { name: "Batal" }));
    expect(screen.getByText("Cabang Surabaya")).toBeTruthy();
    expect(api.updateBranch).not.toHaveBeenCalled();
  });

  it("Hapus meminta konfirmasi dulu dan menyebut akibatnya", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await bukaHalaman();
    const hapus = screen.getByRole("button", { name: "Hapus Cabang Medan" });
    fireEvent.click(hapus);
    expect(confirm).toHaveBeenCalledWith(
      "Hapus Cabang Medan? Tindakan ini tidak bisa dibatalkan. Lokasi di cabang ini tetap ada, tetapi tidak lagi punya cabang."
    );
    expect(api.deleteBranch).not.toHaveBeenCalled();

    confirm.mockReturnValue(true);
    fireEvent.click(hapus);
    await waitFor(() => expect(api.listBranches).toHaveBeenCalledTimes(2));
    expect(api.deleteBranch).toHaveBeenCalledWith(22);
  });
});
