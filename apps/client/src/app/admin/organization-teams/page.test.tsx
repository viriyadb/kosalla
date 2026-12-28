import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const api = vi.hoisted(() => ({
  getOrganizations: vi.fn(),
  getTeamGroups: vi.fn(),
  getOrgTeams: vi.fn(),
  attachTeam: vi.fn(),
  detachTeam: vi.fn(),
}));
vi.mock("@/lib/organization-teams", () => api);

import OrganizationTeamsPage from "./page";

const DBA = { id: 3, name: "DBA", code: "dba", is_active: true };
const INFRA = { id: 4, name: "Infra", code: "infra", is_active: false };
const APPS = { id: 5, name: "Aplikasi", code: "apps", is_active: true };

beforeEach(() => {
  vi.resetAllMocks();
  api.getOrganizations.mockResolvedValue([
    { id: 1, name: "PT Sinar Niaga" },
    { id: 2, name: "PT Maju Jaya" },
  ]);
  api.getTeamGroups.mockResolvedValue([DBA, INFRA, APPS]);
  api.getOrgTeams.mockImplementation((_t: unknown, orgId: number) => Promise.resolve(orgId === 1 ? [DBA, INFRA] : [APPS]));
  api.attachTeam.mockResolvedValue({});
  api.detachTeam.mockResolvedValue({});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const muatTim = () => api.getOrgTeams.mock.calls.map((c) => c[1]);
const tombolHubungkan = () => screen.getByRole("button", { name: "Hubungkan tim" }) as HTMLButtonElement;

async function bukaHalaman() {
  render(<OrganizationTeamsPage />);
  await screen.findByText("DBA");
}
async function bukaPanel() {
  await bukaHalaman();
  fireEvent.click(tombolHubungkan());
  const panel = screen.getByRole("dialog", { name: "Hubungkan tim" });
  await within(panel).findByLabelText("Grup tim");
  return panel;
}
const pilihan = (panel: HTMLElement) => within(panel).getByLabelText("Grup tim") as HTMLSelectElement;
const pilih = (panel: HTMLElement, id: string) => fireEvent.change(pilihan(panel), { target: { value: id } });
const simpan = (panel: HTMLElement) => fireEvent.click(within(panel).getByRole("button", { name: "Simpan" }));

describe("/admin/organization-teams: daftar dulu", () => {
  it("judul dan penjelas sama saat memuat dan sesudahnya, tanpa formulir", async () => {
    render(<OrganizationTeamsPage />);
    const kepala = () => {
      expect(screen.getByRole("heading", { level: 1, name: "Tim organisasi" })).toBeTruthy();
      expect(screen.getByText("Tim yang menangani tiket tiap organisasi.")).toBeTruthy();
    };
    kepala();
    expect(screen.getByText("Memuat…")).toBeTruthy();
    await screen.findByText("DBA");
    kepala();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByLabelText("Grup tim")).toBeNull();
    expect(muatTim()).toEqual([1]);

    const [dba, infra] = screen.getAllByRole("listitem");
    expect(within(dba).getByText("dba")).toBeTruthy();
    expect(within(dba).getByText("Aktif")).toBeTruthy();
    expect(within(infra).getByText("Nonaktif")).toBeTruthy();
  });

  it("tidak memuat teks Inggris atau ID teknis, juga saat panel terbuka", async () => {
    await bukaPanel();
    expect(document.body.textContent).not.toMatch(
      /Organization|Team|Attach|Detach|List|Code|Active|Inactive|Loading|Select|ID:|\/admin/i
    );
    expect(document.querySelector('[aria-label="Detach"]')).toBeNull();
  });

  it("saringan Organisasi memuat tim organisasi yang dipilih", async () => {
    await bukaHalaman();
    fireEvent.change(screen.getByLabelText("Organisasi"), { target: { value: "2" } });
    expect(await screen.findByText("Aplikasi")).toBeTruthy();
    expect(screen.queryByText("DBA")).toBeNull();
    expect(muatTim()).toEqual([1, 2]);
  });

  it("jawaban organisasi sebelumnya yang datang terlambat tidak menimpa daftar", async () => {
    let terlambat: (rows: unknown[]) => void = () => {};
    api.getOrgTeams.mockImplementation((_t: unknown, orgId: number) =>
      orgId === 1 ? new Promise((resolve) => (terlambat = resolve)) : Promise.resolve([APPS])
    );
    render(<OrganizationTeamsPage />);
    const saringan = await screen.findByLabelText("Organisasi");
    await waitFor(() => expect(muatTim()).toEqual([1]));
    fireEvent.change(saringan, { target: { value: "2" } });
    await screen.findByText("Aplikasi");
    await waitFor(async () => terlambat([DBA]));
    expect(screen.queryByText("DBA")).toBeNull();
    expect(screen.getByText("Aplikasi")).toBeTruthy();
  });

  it("membedakan kosong dan gagal dimuat", async () => {
    api.getOrgTeams.mockResolvedValueOnce([]);
    render(<OrganizationTeamsPage />);
    expect(await screen.findByText("Belum ada tim untuk organisasi ini. Hubungkan tim pertama.")).toBeTruthy();
    cleanup();

    api.getOrgTeams.mockRejectedValueOnce(new Error("Server sedang bermasalah."));
    render(<OrganizationTeamsPage />);
    expect((await screen.findByRole("alert")).textContent).toBe("Server sedang bermasalah.");
    expect(screen.getByText("Daftar tim belum bisa ditampilkan.")).toBeTruthy();
    expect(screen.queryByText(/Belum ada tim/)).toBeNull();
  });

  it("tanpa organisasi: tombol Hubungkan nonaktif dengan keterangan", async () => {
    api.getOrganizations.mockResolvedValue([]);
    render(<OrganizationTeamsPage />);
    expect(await screen.findByText("Pilih organisasi dulu.")).toBeTruthy();
    expect(tombolHubungkan().disabled).toBe(true);
    expect(screen.getByText("Belum ada organisasi. Tambah dulu di halaman Organisasi.")).toBeTruthy();
  });
});

describe("/admin/organization-teams: panel Hubungkan tim", () => {
  it("simpan berhasil: payload tetap, panel tertutup, pilihan kembali ke awal, daftar dimuat ulang", async () => {
    const panel = await bukaPanel();
    expect(within(panel).getByText("PT Sinar Niaga")).toBeTruthy();
    expect(pilihan(panel).value).toBe("3");
    pilih(panel, "5");
    simpan(panel);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.attachTeam.mock.calls.map((c) => c.slice(1))).toEqual([[1, 5]]);
    await waitFor(() => expect(muatTim()).toEqual([1, 1]));
    expect(screen.getByRole("status").textContent).toBe("Aplikasi terhubung dengan PT Sinar Niaga.");

    fireEvent.click(tombolHubungkan());
    expect(pilihan(screen.getByRole("dialog")).value).toBe("3");
  });

  it("tim yang sudah terhubung ditolak di dalam panel tanpa memanggil API", async () => {
    const panel = await bukaPanel();
    simpan(panel);
    expect(within(panel).getByRole("alert").textContent).toBe("Tim sudah terdaftar di organisasi ini.");
    expect(api.attachTeam).not.toHaveBeenCalled();
  });

  it("membedakan belum ada grup tim dan grup tim gagal dimuat; Simpan nonaktif", async () => {
    const teks = async () => {
      await bukaHalaman();
      fireEvent.click(tombolHubungkan());
      const panel = screen.getByRole("dialog");
      expect((within(panel).getByRole("button", { name: "Simpan" }) as HTMLButtonElement).disabled).toBe(true);
      return panel;
    };
    api.getTeamGroups.mockResolvedValue([]);
    expect(within(await teks()).getByText("Belum ada grup tim. Tambah dulu di halaman Grup tim.")).toBeTruthy();
    cleanup();

    api.getTeamGroups.mockRejectedValue(new Error("Gagal."));
    expect(
      within(await teks()).getByText("Daftar grup tim belum bisa dimuat. Muat ulang halaman ini untuk menghubungkan tim.")
    ).toBeTruthy();
  });

  it("simpan gagal: panel tetap terbuka, pesan di dalam panel, pilihan tidak hilang", async () => {
    api.attachTeam.mockRejectedValue(new Error("Tidak bisa dihubungkan."));
    const panel = await bukaPanel();
    pilih(panel, "5");
    simpan(panel);
    expect((await within(panel).findByRole("alert")).textContent).toBe("Tidak bisa dihubungkan.");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(pilihan(panel).value).toBe("5");
  });

  it("panel tidak bisa ditutup selama menyimpan", async () => {
    let tolak: (e: Error) => void = () => {};
    api.attachTeam.mockReturnValue(new Promise((_, reject) => (tolak = reject)));
    const panel = await bukaPanel();
    pilih(panel, "5");
    simpan(panel);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeTruthy();
    tolak(new Error("Gagal."));
    expect((await within(panel).findByRole("alert")).textContent).toBe("Gagal.");
  });

  it("sudah tersimpan tetapi daftar gagal dimuat ulang: panel tetap tertutup, galat di halaman", async () => {
    const panel = await bukaPanel();
    api.getOrgTeams.mockRejectedValue(new Error("Server sedang bermasalah."));
    pilih(panel, "5");
    simpan(panel);
    expect((await screen.findByRole("alert")).textContent).toBe("Server sedang bermasalah.");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("DBA")).toBeTruthy();
  });
});

describe("/admin/organization-teams: aksi baris", () => {
  it("Lepas meminta konfirmasi dulu dan menyebut akibatnya", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await bukaHalaman();
    const lepas = screen.getByRole("button", { name: "Lepas DBA" });
    fireEvent.click(lepas);
    expect(confirm).toHaveBeenCalledWith(
      "Lepas DBA dari PT Sinar Niaga? Tiket yang sudah ada tidak dipindahkan, tetapi anggota yang hanya terhubung lewat tim ini " +
        "tidak bisa lagi membuka tiket organisasi ini. Tiket baru tidak lagi diarahkan ke tim ini lewat produknya."
    );
    expect(api.detachTeam).not.toHaveBeenCalled();

    confirm.mockReturnValue(true);
    fireEvent.click(lepas);
    await waitFor(() => expect(muatTim()).toEqual([1, 1]));
    expect(api.detachTeam.mock.calls.map((c) => c.slice(1))).toEqual([[1, 3]]);
  });
});
