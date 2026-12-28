import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const api = vi.hoisted(() => ({
  getOrganizations: vi.fn(),
  getLocations: vi.fn(),
  createLocation: vi.fn(),
  deleteLocation: vi.fn(),
  listBranches: vi.fn(),
}));
vi.mock("@/lib/organizations", () => ({ getOrganizations: api.getOrganizations }));
vi.mock("@/lib/locations", () => api);
vi.mock("@/lib/branches", () => ({ listBranches: api.listBranches }));

import LocationsPage from "./page";

const PUSAT = { id: 11, organization_id: 4, branch_id: 21, name: "Kantor Pusat", address: "Jl. Sudirman 1" };
const GUDANG = { id: 12, organization_id: 4, branch_id: null, name: "Gudang Timur", address: null };
const TOKO = { id: 13, organization_id: 5, branch_id: null, name: "Toko Bandung", address: null };

beforeEach(() => {
  vi.resetAllMocks();
  api.getOrganizations.mockResolvedValue([
    { id: 4, name: "PT Sinar Niaga" },
    { id: 5, name: "PT Maju Jaya" },
  ]);
  api.getLocations.mockImplementation((orgId: number) => Promise.resolve(orgId === 4 ? [PUSAT, GUDANG] : [TOKO]));
  api.listBranches.mockImplementation((orgId: number) =>
    Promise.resolve(orgId === 4 ? [{ id: 21, organization_id: 4, name: "Cabang Surabaya", code: "SBY", status: "active" }] : [])
  );
  api.createLocation.mockResolvedValue({});
  api.deleteLocation.mockResolvedValue(null);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const tombolTambah = () => screen.getByRole("button", { name: "Tambah lokasi" }) as HTMLButtonElement;

async function bukaHalaman() {
  render(<LocationsPage />);
  await screen.findByText("Kantor Pusat");
}

async function bukaPanel() {
  await bukaHalaman();
  await screen.findByText("Cabang Surabaya");
  fireEvent.click(tombolTambah());
  return screen.getByRole("dialog", { name: "Tambah lokasi" });
}

function isi(panel: HTMLElement, label: string, value: string) {
  fireEvent.change(within(panel).getByLabelText(label), { target: { value } });
}
const simpan = (panel: HTMLElement) => fireEvent.click(within(panel).getByRole("button", { name: "Simpan" }));

describe("/admin/locations: daftar dulu", () => {
  it("menampilkan daftar organisasi pertama tanpa formulir saat dibuka", async () => {
    await bukaHalaman();
    expect(screen.getByRole("heading", { level: 1, name: "Lokasi" })).toBeTruthy();
    expect(screen.getByText("Tempat operasional customer, dikelompokkan per organisasi.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByLabelText("Nama lokasi")).toBeNull();
    expect(api.getLocations.mock.calls).toEqual([[4]]);

    const [pusat, gudang] = screen.getAllByRole("listitem");
    expect(await within(pusat).findByText("Cabang Surabaya")).toBeTruthy();
    expect(within(pusat).getByText("Jl. Sudirman 1")).toBeTruthy();
    expect(within(gudang).getByText("Belum ada alamat")).toBeTruthy();
    expect(screen.getByText("2 lokasi")).toBeTruthy();
  });

  it("tidak memuat teks Inggris atau ID teknis, juga saat panel terbuka", async () => {
    await bukaPanel();
    expect(document.body.textContent).not.toMatch(
      /Location|Organization|Address|optional|Create|List|Delete|Loading|Select|ID:|Cabang #|\borg\b/
    );
    expect(document.querySelector('[aria-label="Delete"]')).toBeNull();
  });

  it("daftar cabang gagal dimuat: lokasi tetap tampil tanpa nomor cabang, formulir tidak bilang belum ada cabang", async () => {
    api.listBranches.mockRejectedValue(new Error("Gagal."));
    await bukaHalaman();
    expect(await screen.findByText("Nama cabang tidak tersedia")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/#21/);
    fireEvent.click(tombolTambah());
    const cabang = screen.getByLabelText("Cabang (opsional)") as HTMLSelectElement;
    expect(cabang.disabled).toBe(true);
    expect(cabang.textContent).toBe("Daftar cabang gagal dimuat");
  });

  it("saringan Organisasi memuat lokasi dan cabang organisasi yang dipilih", async () => {
    await bukaHalaman();
    fireEvent.change(screen.getByLabelText("Organisasi"), { target: { value: "5" } });
    expect(await screen.findByText("Toko Bandung")).toBeTruthy();
    expect(screen.queryByText("Kantor Pusat")).toBeNull();
    expect(api.getLocations).toHaveBeenLastCalledWith(5);
    expect(api.listBranches).toHaveBeenLastCalledWith(5);
    fireEvent.click(tombolTambah());
    const cabang = screen.getByLabelText("Cabang (opsional)") as HTMLSelectElement;
    expect(cabang.disabled).toBe(true);
    expect(cabang.textContent).toBe("Belum ada cabang di organisasi ini");
  });

  it("jawaban organisasi sebelumnya yang datang terlambat tidak menimpa daftar", async () => {
    let terlambat: (rows: unknown[]) => void = () => {};
    api.getLocations.mockImplementation((orgId: number) =>
      orgId === 4 ? new Promise((resolve) => (terlambat = resolve)) : Promise.resolve([TOKO])
    );
    render(<LocationsPage />);
    fireEvent.change(await screen.findByLabelText("Organisasi"), { target: { value: "5" } });
    await screen.findByText("Toko Bandung");
    await waitFor(async () => terlambat([PUSAT]));
    expect(screen.queryByText("Kantor Pusat")).toBeNull();
    expect(screen.getByText("Toko Bandung")).toBeTruthy();
  });

  it("membedakan sedang memuat, kosong, dan gagal dimuat", async () => {
    api.getLocations.mockResolvedValueOnce([]);
    render(<LocationsPage />);
    expect(screen.getByText("Memuat…")).toBeTruthy();
    expect(await screen.findByText("Belum ada lokasi. Tambah lokasi pertama.")).toBeTruthy();
    cleanup();

    api.getLocations.mockRejectedValueOnce(new Error("Server sedang bermasalah."));
    render(<LocationsPage />);
    expect((await screen.findByRole("alert")).textContent).toBe("Server sedang bermasalah.");
    expect(screen.queryByText(/Belum ada lokasi/)).toBeNull();
  });

  it("tanpa organisasi: tombol Tambah nonaktif dengan keterangan", async () => {
    api.getOrganizations.mockResolvedValue([]);
    render(<LocationsPage />);
    expect(await screen.findByText("Pilih organisasi dulu.")).toBeTruthy();
    expect(tombolTambah().disabled).toBe(true);
    expect(screen.getByText(/Belum ada organisasi/)).toBeTruthy();
  });
});

describe("/admin/locations: panel Tambah lokasi", () => {
  it("simpan berhasil: payload tetap, panel tertutup, formulir kosong, daftar dimuat ulang", async () => {
    const panel = await bukaPanel();
    expect(within(panel).getByText("PT Sinar Niaga")).toBeTruthy();
    isi(panel, "Nama lokasi", "  Kantor Solo ");
    isi(panel, "Alamat (opsional)", " Jl. Slamet Riyadi ");
    isi(panel, "Cabang (opsional)", "21");
    simpan(panel);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.createLocation.mock.calls).toEqual([
      [4, { name: "Kantor Solo", address: "Jl. Slamet Riyadi", branch_id: 21 }],
    ]);
    expect(api.getLocations.mock.calls).toEqual([[4], [4]]);
    expect(screen.getByRole("status").textContent).toBe("Lokasi Kantor Solo berhasil ditambahkan.");

    fireEvent.click(tombolTambah());
    for (const label of ["Nama lokasi", "Alamat (opsional)", "Cabang (opsional)"]) {
      expect((screen.getByLabelText(label) as HTMLInputElement).value).toBe("");
    }
  });

  it("isian opsional yang kosong tetap dikirim sebagai null", async () => {
    const panel = await bukaPanel();
    isi(panel, "Nama lokasi", "Kantor Solo");
    simpan(panel);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.createLocation).toHaveBeenCalledWith(4, { name: "Kantor Solo", address: null, branch_id: null });
  });

  it("nama kosong ditolak di dalam panel tanpa memanggil API", async () => {
    const panel = await bukaPanel();
    simpan(panel);
    expect(within(panel).getByRole("alert").textContent).toBe("Nama lokasi wajib diisi.");
    expect(api.createLocation).not.toHaveBeenCalled();
  });

  it("simpan gagal: panel tetap terbuka, pesan di dalam panel, isian tidak hilang", async () => {
    api.createLocation.mockRejectedValue(new Error("Nama sudah dipakai."));
    const panel = await bukaPanel();
    isi(panel, "Nama lokasi", "Kantor Solo");
    isi(panel, "Cabang (opsional)", "21");
    simpan(panel);
    expect((await within(panel).findByRole("alert")).textContent).toBe("Nama sudah dipakai.");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect((within(panel).getByLabelText("Nama lokasi") as HTMLInputElement).value).toBe("Kantor Solo");
    expect((within(panel).getByLabelText("Cabang (opsional)") as HTMLSelectElement).value).toBe("21");
  });

  it("panel tidak bisa ditutup selama menyimpan", async () => {
    let tolak: (e: Error) => void = () => {};
    api.createLocation.mockReturnValue(new Promise((_, reject) => (tolak = reject)));
    const panel = await bukaPanel();
    isi(panel, "Nama lokasi", "Kantor Solo");
    simpan(panel);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeTruthy();
    tolak(new Error("Gagal."));
    expect((await within(panel).findByRole("alert")).textContent).toBe("Gagal.");
  });

  it("sudah tersimpan tetapi daftar gagal dimuat ulang: panel tetap tertutup, galat di halaman", async () => {
    const panel = await bukaPanel();
    api.getLocations.mockRejectedValue(new Error("Server sedang bermasalah."));
    isi(panel, "Nama lokasi", "Kantor Solo");
    simpan(panel);
    expect((await screen.findByRole("alert")).textContent).toBe("Server sedang bermasalah.");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Kantor Pusat")).toBeTruthy();
  });
});

describe("/admin/locations: aksi baris", () => {
  it("Hapus meminta konfirmasi dulu dan menyebut akibatnya", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await bukaHalaman();
    const hapus = screen.getByRole("button", { name: "Hapus Gudang Timur" });
    fireEvent.click(hapus);
    expect(confirm).toHaveBeenCalledWith(
      "Hapus lokasi Gudang Timur? Tindakan ini tidak bisa dibatalkan. Tiket di lokasi ini tetap ada, tetapi tidak lagi punya lokasi."
    );
    expect(api.deleteLocation).not.toHaveBeenCalled();

    confirm.mockReturnValue(true);
    fireEvent.click(hapus);
    await waitFor(() => expect(api.getLocations).toHaveBeenCalledTimes(2));
    expect(api.deleteLocation).toHaveBeenCalledWith(12);
  });
});
