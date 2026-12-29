import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const api = vi.hoisted(() => ({
  getEngineers: vi.fn(),
  getEngineerCandidates: vi.fn(),
  createEngineer: vi.fn(),
  deleteEngineer: vi.fn(),
}));
vi.mock("@/lib/engineers", () => api);

import EngineersPage from "./page";

const ANDI = {
  id: 1,
  user_id: 5,
  title: "DBA",
  level: "senior",
  phone: "0811",
  is_active: true,
  user: { id: 5, name: "Andi Pratama", email: "andi@viriya.example" },
};
const BUDI = {
  id: 2,
  user_id: 6,
  title: null,
  level: "mid",
  phone: null,
  is_active: false,
  user: { id: 6, name: "Budi Santoso", email: "budi@viriya.example" },
};

beforeEach(() => {
  vi.resetAllMocks();
  api.getEngineers.mockResolvedValue({ data: [ANDI, BUDI] });
  api.getEngineerCandidates.mockResolvedValue([{ id: 9, name: "Citra Dewi", email: "citra@viriya.example" }]);
  api.createEngineer.mockResolvedValue({});
  api.deleteEngineer.mockResolvedValue(null);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const tombolTambah = () => screen.getByRole("button", { name: "Tambah engineer" });
const KOLOM = ["Pengguna", "Jabatan (opsional)", "Tingkat", "Telepon (opsional)"];

async function bukaHalaman() {
  render(<EngineersPage />);
  await screen.findByText("Andi Pratama");
}

async function bukaPanel() {
  await bukaHalaman();
  fireEvent.click(tombolTambah());
  const panel = screen.getByRole("dialog", { name: "Tambah engineer" });
  await within(panel).findByRole("option", { name: /Citra Dewi/ });
  return panel;
}

function isi(panel: HTMLElement, label: string, value: string) {
  fireEvent.change(within(panel).getByLabelText(label), { target: { value } });
}
const nilai = (panel: HTMLElement) => KOLOM.map((k) => (within(panel).getByLabelText(k) as HTMLInputElement).value);
const simpan = (panel: HTMLElement) => fireEvent.click(within(panel).getByRole("button", { name: "Simpan" }));

describe("/admin/engineers: daftar dulu", () => {
  it("menampilkan daftar tanpa formulir saat dibuka", async () => {
    await bukaHalaman();
    expect(screen.getByRole("heading", { level: 1, name: "Engineer" })).toBeTruthy();
    expect(screen.getByText("Profil engineer: jabatan, tingkat, dan telepon. Siapa yang menangani tiket diatur di Anggota tim.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByLabelText("Pengguna")).toBeNull();

    const [andi, budi] = screen.getAllByRole("listitem");
    expect(within(andi).getByText("Senior")).toBeTruthy();
    expect(within(andi).getByText("Aktif")).toBeTruthy();
    expect(within(andi).getByText("andi@viriya.example · DBA · 0811")).toBeTruthy();
    expect(within(budi).getByText("Menengah")).toBeTruthy();
    expect(within(budi).getByText("Nonaktif")).toBeTruthy();
    expect(within(budi).getByText("budi@viriya.example")).toBeTruthy();
  });

  it("tidak memuat teks Inggris atau ID teknis, juga saat panel terbuka", async () => {
    await bukaPanel();
    expect(document.body.textContent).not.toMatch(
      /Engineers|Create|List|Title|Phone|Active|Inactive|Loading|Selected|Setup|\buser\b|ID:/
    );
    expect(document.querySelector('[aria-label="Delete"]')).toBeNull();
  });

  it("membedakan sedang memuat, kosong, dan gagal dimuat", async () => {
    api.getEngineers.mockResolvedValueOnce({ data: [] });
    render(<EngineersPage />);
    expect(screen.getByText("Memuat…")).toBeTruthy();
    expect(await screen.findByText("Belum ada engineer. Tambah engineer pertama.")).toBeTruthy();
    cleanup();

    api.getEngineers.mockRejectedValueOnce(new Error("Server sedang bermasalah."));
    render(<EngineersPage />);
    expect((await screen.findByRole("alert")).textContent).toBe("Server sedang bermasalah.");
    expect(screen.getByText("Daftar engineer belum bisa ditampilkan.")).toBeTruthy();
    expect(screen.queryByText(/Belum ada engineer/)).toBeNull();
  });
});

describe("/admin/engineers: panel Tambah engineer", () => {
  it("simpan berhasil: payload tetap, panel tertutup, formulir kosong, daftar dan calon dimuat ulang", async () => {
    const panel = await bukaPanel();
    isi(panel, "Pengguna", "9");
    isi(panel, "Jabatan (opsional)", " Infra ");
    isi(panel, "Tingkat", "lead");
    isi(panel, "Telepon (opsional)", " 0822 ");
    fireEvent.click(within(panel).getByLabelText("Aktif"));
    simpan(panel);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.createEngineer.mock.calls).toEqual([
      [{ user_id: 9, title: "Infra", level: "lead", phone: "0822", is_active: false }],
    ]);
    await waitFor(() => expect(api.getEngineerCandidates).toHaveBeenCalledTimes(2));
    expect(api.getEngineers).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("status").textContent).toBe("Citra Dewi berhasil ditambahkan.");

    fireEvent.click(tombolTambah());
    const lagi = screen.getByRole("dialog");
    expect(nilai(lagi)).toEqual(["", "", "mid", ""]);
    expect((within(lagi).getByLabelText("Aktif") as HTMLInputElement).checked).toBe(true);
  });

  it("isian opsional yang kosong tetap dikirim sebagai null", async () => {
    const panel = await bukaPanel();
    isi(panel, "Pengguna", "9");
    simpan(panel);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.createEngineer).toHaveBeenCalledWith({ user_id: 9, title: null, level: "mid", phone: null, is_active: true });
  });

  it("tanpa pengguna ditolak di dalam panel tanpa memanggil API", async () => {
    const panel = await bukaPanel();
    simpan(panel);
    expect(within(panel).getByRole("alert").textContent).toBe("Pilih pengguna dulu.");
    expect(api.createEngineer).not.toHaveBeenCalled();
  });

  it("simpan gagal: panel tetap terbuka, pesan di dalam panel, isian tidak hilang", async () => {
    api.createEngineer.mockRejectedValue(new Error("Pengguna sudah terdaftar."));
    const panel = await bukaPanel();
    isi(panel, "Pengguna", "9");
    isi(panel, "Jabatan (opsional)", "Infra");
    simpan(panel);
    expect((await within(panel).findByRole("alert")).textContent).toBe("Pengguna sudah terdaftar.");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(nilai(panel)).toEqual(["9", "Infra", "mid", ""]);
  });

  it("panel tidak bisa ditutup selama menyimpan", async () => {
    let tolak: (e: Error) => void = () => {};
    api.createEngineer.mockReturnValue(new Promise((_, reject) => (tolak = reject)));
    const panel = await bukaPanel();
    isi(panel, "Pengguna", "9");
    simpan(panel);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeTruthy();
    tolak(new Error("Gagal."));
    expect((await within(panel).findByRole("alert")).textContent).toBe("Gagal.");
  });

  it("sudah tersimpan tetapi daftar gagal dimuat ulang: panel tetap tertutup, galat di halaman", async () => {
    const panel = await bukaPanel();
    api.getEngineers.mockRejectedValue(new Error("Server sedang bermasalah."));
    isi(panel, "Pengguna", "9");
    simpan(panel);
    expect((await screen.findByRole("alert")).textContent).toBe("Server sedang bermasalah.");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Andi Pratama")).toBeTruthy();
  });
});

describe("/admin/engineers: aksi baris", () => {
  it("Hapus meminta konfirmasi dulu dan menyebut akibatnya", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await bukaHalaman();
    const hapus = screen.getByRole("button", { name: "Hapus Budi Santoso" });
    fireEvent.click(hapus);
    expect(confirm).toHaveBeenCalledWith(
      "Hapus Budi Santoso? Tindakan ini tidak bisa dibatalkan. Yang dihapus hanya data engineer; akun, grup tim, dan tiketnya tidak berubah."
    );
    expect(api.deleteEngineer).not.toHaveBeenCalled();

    confirm.mockReturnValue(true);
    fireEvent.click(hapus);
    await waitFor(() => expect(api.getEngineers).toHaveBeenCalledTimes(2));
    expect(api.deleteEngineer).toHaveBeenCalledWith(2);
  });

  it("Hapus gagal: galat tampil di halaman, baris tetap ada", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    api.deleteEngineer.mockRejectedValue(new Error("Tidak bisa dihapus."));
    await bukaHalaman();
    fireEvent.click(screen.getByRole("button", { name: "Hapus Budi Santoso" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Tidak bisa dihapus.");
    expect(screen.getByText("Budi Santoso")).toBeTruthy();
  });
});
