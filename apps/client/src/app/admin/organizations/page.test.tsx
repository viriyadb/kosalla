import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const api = vi.hoisted(() => ({
  getOrganizations: vi.fn(),
  createOrganization: vi.fn(),
  updateOrganization: vi.fn(),
  deleteOrganization: vi.fn(),
}));
vi.mock("@/lib/organizations", () => api);
vi.mock("@/lib/fonts", () => ({ onest: { variable: "onest" } }));

import OrganizationsPage from "./page";

beforeEach(() => {
  vi.resetAllMocks();
  api.getOrganizations.mockResolvedValue([
    { id: 4, name: "PT Sinar Niaga" },
    { id: 5, name: "PT Maju Jaya" },
  ]);
  api.createOrganization.mockResolvedValue({});
  api.updateOrganization.mockResolvedValue({});
  api.deleteOrganization.mockResolvedValue(null);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function bukaHalaman() {
  render(<OrganizationsPage />);
  await screen.findByText("PT Sinar Niaga");
}

async function bukaPanel() {
  await bukaHalaman();
  fireEvent.click(screen.getByRole("button", { name: "Tambah organisasi" }));
  return screen.getByRole("dialog", { name: "Tambah organisasi" });
}

const isiNama = (panel: HTMLElement, value: string) =>
  fireEvent.change(within(panel).getByLabelText("Nama organisasi"), { target: { value } });
const simpan = (panel: HTMLElement) => fireEvent.click(within(panel).getByRole("button", { name: "Simpan" }));

describe("/admin/organizations: daftar dulu", () => {
  it("menampilkan daftar tanpa formulir saat dibuka", async () => {
    await bukaHalaman();
    expect(screen.getByRole("heading", { level: 1, name: "Organisasi" })).toBeTruthy();
    expect(screen.getByText("Perusahaan customer yang dilayani Viriya.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByLabelText("Nama organisasi")).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("tidak memuat teks Inggris atau ID teknis, juga saat panel dan ubah-di-tempat terbuka", async () => {
    await bukaPanel();
    fireEvent.click(screen.getByRole("button", { name: "Ubah PT Maju Jaya" }));
    expect(document.body.textContent).not.toMatch(/Organization|Create|List|Edit|Delete|Save|Cancel|Loading|Setup|ID:/);
    expect(document.querySelector('[placeholder*="Organization"], [aria-label="Delete"]')).toBeNull();
  });

  it("membedakan sedang memuat, kosong, dan gagal dimuat", async () => {
    api.getOrganizations.mockResolvedValueOnce([]);
    render(<OrganizationsPage />);
    expect(screen.getByText("Memuat…")).toBeTruthy();
    expect(await screen.findByText("Belum ada organisasi. Tambah organisasi pertama.")).toBeTruthy();
    cleanup();

    api.getOrganizations.mockRejectedValueOnce(new Error("Server sedang bermasalah."));
    render(<OrganizationsPage />);
    expect((await screen.findByRole("alert")).textContent).toBe("Server sedang bermasalah.");
    expect(screen.queryByText(/Belum ada organisasi/)).toBeNull();
    expect(screen.queryByText("Memuat…")).toBeNull();
  });
});

describe("/admin/organizations: panel Tambah organisasi", () => {
  it("simpan berhasil: payload tetap, panel tertutup, formulir kosong, daftar dimuat ulang", async () => {
    const panel = await bukaPanel();
    isiNama(panel, "  PT Baru  ");
    simpan(panel);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.createOrganization.mock.calls).toEqual([[{ name: "PT Baru" }]]);
    expect(api.getOrganizations).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("status").textContent).toBe("Organisasi PT Baru berhasil ditambahkan.");

    fireEvent.click(screen.getByRole("button", { name: "Tambah organisasi" }));
    expect((screen.getByLabelText("Nama organisasi") as HTMLInputElement).value).toBe("");
  });

  it("nama kosong ditolak di dalam panel tanpa memanggil API", async () => {
    const panel = await bukaPanel();
    isiNama(panel, "   ");
    simpan(panel);
    expect(within(panel).getByRole("alert").textContent).toBe("Nama organisasi wajib diisi.");
    expect(api.createOrganization).not.toHaveBeenCalled();
  });

  it("simpan gagal: panel tetap terbuka, pesan di dalam panel, isian tidak hilang", async () => {
    api.createOrganization.mockRejectedValue(new Error("Nama sudah dipakai."));
    const panel = await bukaPanel();
    isiNama(panel, "PT Baru");
    simpan(panel);
    expect((await within(panel).findByRole("alert")).textContent).toBe("Nama sudah dipakai.");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect((within(panel).getByLabelText("Nama organisasi") as HTMLInputElement).value).toBe("PT Baru");
  });

  it("panel tidak bisa ditutup selama menyimpan", async () => {
    let tolak: (e: Error) => void = () => {};
    api.createOrganization.mockReturnValue(new Promise((_, reject) => (tolak = reject)));
    const panel = await bukaPanel();
    isiNama(panel, "PT Baru");
    simpan(panel);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect((within(panel).getByRole("button", { name: "Menyimpan…" }) as HTMLButtonElement).disabled).toBe(true);
    tolak(new Error("Gagal."));
    expect((await within(panel).findByRole("alert")).textContent).toBe("Gagal.");
  });

  it("sudah tersimpan tetapi daftar gagal dimuat ulang: panel tetap tertutup, galat di halaman", async () => {
    const panel = await bukaPanel();
    api.getOrganizations.mockRejectedValue(new Error("Server sedang bermasalah."));
    isiNama(panel, "PT Baru");
    simpan(panel);
    expect((await screen.findByRole("alert")).textContent).toBe("Server sedang bermasalah.");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("PT Sinar Niaga")).toBeTruthy();
  });

  it("Batal menutup panel tanpa mengirim apa pun", async () => {
    const panel = await bukaPanel();
    fireEvent.click(within(panel).getByRole("button", { name: "Batal" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(api.createOrganization).not.toHaveBeenCalled();
  });
});

describe("/admin/organizations: aksi baris", () => {
  it("Ubah menyimpan nama baru di tempat, Batal mengembalikan baris", async () => {
    await bukaHalaman();
    fireEvent.click(screen.getByRole("button", { name: "Ubah PT Sinar Niaga" }));
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    expect(screen.getByText("PT Sinar Niaga")).toBeTruthy();
    expect(api.updateOrganization).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Ubah PT Sinar Niaga" }));
    const isian = screen.getByLabelText("Nama organisasi") as HTMLInputElement;
    expect(isian.value).toBe("PT Sinar Niaga");
    fireEvent.change(isian, { target: { value: " PT Sinar Abadi " } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(api.getOrganizations).toHaveBeenCalledTimes(2));
    expect(api.updateOrganization.mock.calls).toEqual([[4, { name: "PT Sinar Abadi" }]]);
    expect(screen.queryByLabelText("Nama organisasi")).toBeNull();
  });

  it("Ubah gagal: isian tetap terbuka dan galat tampil", async () => {
    api.updateOrganization.mockRejectedValue(new Error("Nama sudah dipakai."));
    await bukaHalaman();
    fireEvent.click(screen.getByRole("button", { name: "Ubah PT Sinar Niaga" }));
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Nama sudah dipakai.");
    expect(screen.getByLabelText("Nama organisasi")).toBeTruthy();
  });

  async function bukaHapus() {
    await bukaHalaman();
    fireEvent.click(screen.getByRole("button", { name: "Hapus PT Maju Jaya" }));
    const dialog = screen.getByRole("dialog", { name: "Hapus organisasi PT Maju Jaya?" });
    return {
      dialog,
      isian: within(dialog).getByLabelText("Ketik nama organisasi untuk menghapus") as HTMLInputElement,
      tombol: within(dialog).getByRole("button", { name: "Hapus permanen" }) as HTMLButtonElement,
    };
  }
  const ketik = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

  it("Hapus: menyebut data yang ikut terhapus, tombol mati sampai namanya cocok", async () => {
    const { dialog, isian, tombol } = await bukaHapus();
    expect(dialog.textContent).toContain(
      "Tiket, balasan, lampiran, kontrak, produk, lokasi, cabang, dan akun pengguna organisasi ini ikut terhapus dan tidak bisa dikembalikan."
    );
    for (const salah of ["", "PT Maju", "PT Sinar Niaga"]) {
      ketik(isian, salah);
      expect(tombol.disabled).toBe(true);
    }
    ketik(isian, "PT Maju");
    fireEvent.submit(isian.form!); // Enter dengan nama belum lengkap
    expect(api.deleteOrganization).not.toHaveBeenCalled();
  });

  it("Hapus: nama cocok (huruf besar/kecil dan spasi tepi diabaikan) menghapus lalu memuat ulang", async () => {
    const { isian, tombol } = await bukaHapus();
    ketik(isian, " pt maju jaya ");
    expect(tombol.disabled).toBe(false);
    fireEvent.click(tombol);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.deleteOrganization.mock.calls).toEqual([[5]]);
    expect(api.getOrganizations).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("status").textContent).toBe("Organisasi PT Maju Jaya sudah dihapus.");
  });

  it("Hapus: Batal tidak menghapus, dan isian kosong lagi saat dibuka untuk organisasi lain", async () => {
    const { dialog, isian } = await bukaHapus();
    ketik(isian, "PT Maju Jaya");
    fireEvent.click(within(dialog).getByRole("button", { name: "Batal" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Hapus PT Sinar Niaga" }));
    expect((screen.getByLabelText("Ketik nama organisasi untuk menghapus") as HTMLInputElement).value).toBe("");
    expect(api.deleteOrganization).not.toHaveBeenCalled();
  });

  it("Hapus gagal: dialog tetap terbuka dengan pesannya; tidak bisa terkirim dua kali", async () => {
    let tolak: (e: Error) => void = () => {};
    api.deleteOrganization.mockReturnValue(new Promise((_, reject) => (tolak = reject)));
    const { dialog, isian, tombol } = await bukaHapus();
    ketik(isian, "PT Maju Jaya");
    fireEvent.click(tombol);
    fireEvent.submit(isian.form!);
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(api.deleteOrganization).toHaveBeenCalledTimes(1);
    expect(within(dialog).getByRole("button", { name: "Menghapus…" })).toBeTruthy();
    tolak(new Error("Server sedang bermasalah."));
    expect((await within(dialog).findByRole("alert")).textContent).toBe("Server sedang bermasalah.");
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});
