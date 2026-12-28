import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const api = vi.hoisted(() => ({
  getUsers: vi.fn(),
  createUser: vi.fn(),
  deleteUser: vi.fn(),
  updateUser: vi.fn(),
  getLocations: vi.fn(),
}));

vi.mock("@/lib/organizations", () => ({ getOrganizations: () => Promise.resolve([{ id: 1, name: "Viriya" }]) }));
vi.mock("@/lib/locations", () => ({ getLocations: api.getLocations }));
vi.mock("@/lib/users", () => ({
  getUsers: api.getUsers,
  getMasterRoles: () =>
    Promise.resolve([
      { id: 1, name: "superadmin" },
      { id: 2, name: "viriyastaff" },
      { id: 3, name: "custstaff" },
    ]),
  createUser: api.createUser,
  deleteUser: api.deleteUser,
  updateUser: api.updateUser,
}));
vi.mock("@/components/admin/CeoToggle", () => ({ default: () => <p>panel CEO</p> }));
vi.mock("@/components/admin/AccountStatusPanel", () => ({ default: () => <p>panel status akun</p> }));

import UsersPage from "./page";

const ANDI = {
  id: 5,
  name: "Andi Engineer",
  email: "andi@viriya.example",
  is_ceo: true,
  organization: { id: 1, name: "Viriya" },
  location: { id: 11, name: "Kantor Pusat" },
  master_role: { id: 2, name: "viriyastaff" },
};
const SARI = {
  id: 6,
  name: "Sari Wulandari",
  email: "sari@sinarniaga.example",
  is_active: false,
  organization: { id: 4, name: "PT Sinar Niaga" },
  master_role: { id: 3, name: "custstaff" },
};

// Daftar dimuat setelah jeda 350 ms; beri ruang untuk laptop yang sedang sibuk.
const SLOW = { timeout: 5000 };

beforeEach(() => {
  vi.resetAllMocks();
  api.getUsers.mockResolvedValue({ data: [ANDI, SARI], total: 2 });
  api.getLocations.mockResolvedValue([{ id: 11, name: "Kantor Pusat", organization_id: 1 }]);
  api.createUser.mockResolvedValue({ id: 7 });
  api.deleteUser.mockResolvedValue(null);
  api.updateUser.mockResolvedValue({});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function bukaHalaman() {
  render(<UsersPage />);
  await screen.findByText("Andi Engineer", {}, SLOW);
}

async function bukaPanel() {
  await bukaHalaman();
  fireEvent.click(screen.getByRole("button", { name: "Tambah pengguna" }));
  return screen.getByRole("dialog", { name: "Tambah pengguna" });
}

async function isiFormulir(panel: HTMLElement, roleId = "3") {
  const isi = (label: string, value: string) => fireEvent.change(within(panel).getByLabelText(label), { target: { value } });
  isi("Organisasi", "1");
  isi("Peran", roleId);
  isi("Nama", "  Budi  ");
  isi("Email", "budi@viriya.example");
  isi("Kata sandi", "Rahasia#1");
  await within(panel).findByText("Kantor Pusat");
}

const simpan = (panel: HTMLElement) => within(panel).getByRole("button", { name: "Simpan" }) as HTMLButtonElement;

describe("/admin/users: daftar dulu", () => {
  it("menampilkan daftar tanpa formulir saat dibuka", async () => {
    await bukaHalaman();
    expect(screen.getByRole("heading", { level: 1, name: "Pengguna" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByLabelText("Kata sandi")).toBeNull();

    const [andi, sari] = screen.getAllByRole("listitem");
    expect(within(andi).getByText("andi@viriya.example")).toBeTruthy();
    expect(within(andi).getByText("Staf Viriya")).toBeTruthy();
    expect(within(andi).getByText("CEO")).toBeTruthy();
    expect(within(sari).getByText("PT Sinar Niaga")).toBeTruthy();
    expect(within(sari).getByText("Customer")).toBeTruthy();
    expect(within(sari).getByText("Nonaktif")).toBeTruthy();
  });

  it("tidak memuat teks Inggris atau ID teknis, juga saat panel terbuka", async () => {
    const panel = await bukaPanel();
    await isiFormulir(panel);
    expect(document.body.textContent).not.toMatch(
      /Create User|Selected:|\(?ID:|Org:|Loc:|master_role|Organization|Location|Password|Role|custstaff|viriyastaff|auto-selected/
    );
  });

  it("mencari dan menyaring peran lewat API dengan nilai yang sama", async () => {
    await bukaHalaman();
    fireEvent.change(screen.getByLabelText("Cari"), { target: { value: "sari" } });
    fireEvent.change(screen.getByLabelText("Peran"), { target: { value: "custstaff" } });
    await waitFor(() => expect(api.getUsers).toHaveBeenLastCalledWith({ search: "sari", role: "custstaff" }), SLOW);
  });

  it("membedakan sedang memuat, kosong, dan gagal dimuat", async () => {
    api.getUsers.mockResolvedValueOnce({ data: [], total: 0 });
    render(<UsersPage />);
    expect(screen.getByText("Memuat…")).toBeTruthy();
    await screen.findByLabelText("Cari", {}, SLOW);
    expect(screen.queryByText("Belum ada pengguna.")).toBeNull();
    expect(await screen.findByText("Belum ada pengguna.", {}, SLOW)).toBeTruthy();
    cleanup();

    api.getUsers.mockRejectedValueOnce(new Error("Server sedang bermasalah."));
    render(<UsersPage />);
    expect((await screen.findByRole("alert", {}, SLOW)).textContent).toContain("Server sedang bermasalah.");
    expect(screen.queryByText("Belum ada pengguna.")).toBeNull();
  });
});

describe("/admin/users: daftar banyak halaman", () => {
  it("jawaban pencarian lama yang datang terlambat tidak menimpa hasil pencarian baru", async () => {
    let terlambat: (json: unknown) => void = () => {};
    api.getUsers.mockImplementation((p: { search?: string }) =>
      p.search ? Promise.resolve({ data: [SARI] }) : new Promise((resolve) => (terlambat = resolve))
    );
    render(<UsersPage />);
    await waitFor(() => expect(api.getUsers).toHaveBeenCalledTimes(1), SLOW);
    fireEvent.change(screen.getByLabelText("Cari"), { target: { value: "sari" } });
    await screen.findByText("Sari Wulandari", {}, SLOW);
    await act(async () => terlambat({ data: [ANDI, SARI] }));
    expect(screen.queryByText("Andi Engineer")).toBeNull();
    expect(screen.getByText("Sari Wulandari")).toBeTruthy();
  });

  it("daftar yang terpotong ditulis apa adanya, dengan jumlah dari server", async () => {
    api.getUsers.mockResolvedValue({ data: [ANDI, SARI], total: 1200, truncated: true });
    await bukaHalaman();
    expect(screen.getByText("Menampilkan 2 pertama dari 1200 pengguna")).toBeTruthy();
  });
});

describe("/admin/users: panel Tambah pengguna", () => {
  it("isian email dan password tidak diisi otomatis oleh browser dengan akun tersimpan milik admin", async () => {
    const panel = await bukaPanel();

    const email = within(panel).getByLabelText("Email") as HTMLInputElement;
    const password = within(panel).getByLabelText("Kata sandi") as HTMLInputElement;
    const name = within(panel).getByLabelText("Nama") as HTMLInputElement;

    expect(password.getAttribute("autocomplete")).toBe("new-password");
    expect(email.getAttribute("autocomplete")).toBe("off");
    expect(name.getAttribute("autocomplete")).toBe("off");
    expect(email.value).toBe("");
    expect(password.value).toBe("");
  });

  it("Simpan baru aktif setelah semua isian terisi, dan pilihan CEO hanya untuk Staf Viriya", async () => {
    const panel = await bukaPanel();
    expect(simpan(panel).disabled).toBe(true);
    await isiFormulir(panel);
    expect(simpan(panel).disabled).toBe(false);
    expect(within(panel).queryByRole("checkbox")).toBeNull();
    fireEvent.change(within(panel).getByLabelText("Peran"), { target: { value: "2" } });
    expect(within(panel).getByRole("checkbox")).toBeTruthy();
  });

  it("organisasi tanpa lokasi: ada penjelasan dan tidak bisa disimpan", async () => {
    api.getLocations.mockResolvedValue([]);
    const panel = await bukaPanel();
    fireEvent.change(within(panel).getByLabelText("Organisasi"), { target: { value: "1" } });
    expect(await within(panel).findByText(/belum punya lokasi/)).toBeTruthy();
    expect(simpan(panel).disabled).toBe(true);
  });

  it("simpan berhasil: payload tetap, panel tertutup, formulir kosong, daftar dimuat ulang", async () => {
    const panel = await bukaPanel();
    await isiFormulir(panel, "2");
    fireEvent.click(within(panel).getByRole("checkbox"));
    const sebelum = api.getUsers.mock.calls.length;
    fireEvent.click(simpan(panel));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.createUser).toHaveBeenCalledTimes(1);
    expect(api.createUser).toHaveBeenCalledWith({
      name: "Budi",
      email: "budi@viriya.example",
      password: "Rahasia#1",
      organization_id: 1,
      location_id: 11,
      master_role_id: 2,
      is_ceo: true,
    });
    expect(api.getUsers.mock.calls.length).toBe(sebelum + 1);
    expect(screen.getByRole("status").textContent).toBe("Pengguna Budi berhasil ditambahkan.");

    fireEvent.click(screen.getByRole("button", { name: "Tambah pengguna" }));
    for (const label of ["Organisasi", "Nama", "Email", "Kata sandi"]) {
      expect((within(screen.getByRole("dialog")).getByLabelText(label) as HTMLInputElement).value).toBe("");
    }
  });

  it("simpan gagal: panel tetap terbuka, pesan di dalam panel, isian tidak hilang", async () => {
    api.createUser.mockRejectedValue(new Error("Email sudah dipakai."));
    const panel = await bukaPanel();
    await isiFormulir(panel);
    fireEvent.click(simpan(panel));

    expect((await within(panel).findByRole("alert")).textContent).toBe("Email sudah dipakai.");
    expect(screen.getByRole("dialog", { name: "Tambah pengguna" })).toBeTruthy();
    expect((within(panel).getByLabelText("Nama") as HTMLInputElement).value).toBe("  Budi  ");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });

  it("pengguna sudah dibuat tetapi daftar gagal dimuat ulang: panel tetap tertutup supaya tidak disimpan dua kali", async () => {
    const panel = await bukaPanel();
    await isiFormulir(panel);
    api.getUsers.mockRejectedValue(new Error("Server sedang bermasalah."));
    fireEvent.click(simpan(panel));
    expect((await screen.findByRole("alert")).textContent).toBe("Server sedang bermasalah.");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("status")).toBeTruthy();
  });

  it("panel tidak bisa ditutup selama menyimpan, supaya galatnya tidak luput", async () => {
    let tolak: (e: Error) => void = () => {};
    api.createUser.mockReturnValue(new Promise((_, reject) => (tolak = reject)));
    const panel = await bukaPanel();
    await isiFormulir(panel);
    fireEvent.click(simpan(panel));
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeTruthy();
    tolak(new Error("Gagal."));
    expect((await within(panel).findByRole("alert")).textContent).toBe("Gagal.");
  });

  it("Batal menutup panel dan isian masih ada saat dibuka lagi", async () => {
    const panel = await bukaPanel();
    fireEvent.change(within(panel).getByLabelText("Nama"), { target: { value: "Budi" } });
    fireEvent.click(within(panel).getByRole("button", { name: "Batal" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(api.createUser).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Tambah pengguna" }));
    expect((screen.getByLabelText("Nama") as HTMLInputElement).value).toBe("Budi");
  });
});

describe("/admin/users: aksi baris", () => {
  it("Detail membuka rincian beserta status akun dan pilihan CEO", async () => {
    await bukaHalaman();
    fireEvent.click(screen.getByRole("button", { name: "Detail Andi Engineer" }));
    expect(screen.getByText("panel status akun")).toBeTruthy();
    expect(screen.getByText("panel CEO")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByText("panel status akun")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Detail Sari Wulandari" }));
    expect(screen.getByText("panel status akun")).toBeTruthy();
    expect(screen.queryByText("panel CEO")).toBeNull();
  });

  it("Ganti kata sandi memeriksa isian lalu mengirim payload yang sama", async () => {
    await bukaHalaman();
    fireEvent.click(screen.getByRole("button", { name: "Ganti kata sandi Andi Engineer" }));
    const dialog = screen.getByRole("dialog", { name: "Ganti kata sandi" });
    const kirim = within(dialog).getByRole("button", { name: "Simpan kata sandi" });
    const baru = within(dialog).getByLabelText("Kata sandi baru");

    fireEvent.change(baru, { target: { value: "pendek" } });
    fireEvent.click(kirim);
    expect(within(dialog).getByText("Kata sandi minimal 8 karakter.")).toBeTruthy();
    expect(api.updateUser).not.toHaveBeenCalled();

    fireEvent.change(baru, { target: { value: "Rahasia#1" } });
    fireEvent.change(within(dialog).getByLabelText("Ulangi kata sandi baru"), { target: { value: "Rahasia#1" } });
    fireEvent.click(kirim);
    expect(await within(dialog).findByText("Kata sandi berhasil diganti.")).toBeTruthy();
    expect(api.updateUser).toHaveBeenCalledWith(5, { password: "Rahasia#1" });
  });

  it("Hapus meminta konfirmasi dulu", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await bukaHalaman();
    const hapus = screen.getByRole("button", { name: "Hapus Sari Wulandari" });
    fireEvent.click(hapus);
    expect(confirm).toHaveBeenCalledWith("Hapus pengguna Sari Wulandari? Tindakan ini tidak bisa dibatalkan.");
    expect(api.deleteUser).not.toHaveBeenCalled();

    confirm.mockReturnValue(true);
    const sebelum = api.getUsers.mock.calls.length;
    fireEvent.click(hapus);
    await waitFor(() => expect(api.getUsers.mock.calls.length).toBe(sebelum + 1));
    expect(api.deleteUser).toHaveBeenCalledWith(6);
  });
});
