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

import TeamMembersPage from "./page";

const ANDI = { id: 5, name: "Andi Pratama", email: "andi@viriya.example", role: "team-lead", is_active: true };
const BUDI = { id: 6, name: "Budi Santoso", email: "budi@viriya.example", role: "engineer-staff", is_active: false };
const CITRA = { id: 7, name: "Citra Dewi", email: "citra@viriya.example", role: "engineer-manager", is_active: true };

const bawaan = ({ path }: Call): unknown => {
  if (path === "/api/admin/team-groups")
    return { data: [{ id: 3, name: "DBA", code: "dba", is_active: true }, { id: 4, name: "Infra", code: "infra", is_active: true }] };
  if (path === "/api/admin/users/all")
    return {
      data: [
        { id: 5, name: "Andi Pratama", email: "andi@viriya.example", master_role_id: 2 },
        { id: 9, name: "Dina Lestari", email: "dina@viriya.example", master_role_id: 1 },
        { id: 20, name: "Sari Customer", email: "sari@sinarniaga.example", master_role_id: 3 },
      ],
    };
  return { members: path === "/api/admin/team-groups/4/members" ? [CITRA] : [ANDI, BUDI] };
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

const muatAnggota = () => calls.filter((c) => c.method === "GET" && c.path.endsWith("/members")).map((c) => c.path);
const kirim = (method: string) => calls.filter((c) => c.method === method);
const tombolTambah = () => screen.getByRole("button", { name: "Tambah anggota" }) as HTMLButtonElement;

async function bukaHalaman() {
  render(<TeamMembersPage />);
  await screen.findByText("Andi Pratama");
}
async function bukaPanel() {
  await bukaHalaman();
  fireEvent.click(tombolTambah());
  const panel = screen.getByRole("dialog", { name: "Tambah anggota" });
  await within(panel).findByLabelText("Pengguna");
  return panel;
}
function isi(panel: HTMLElement, label: string, value: string) {
  fireEvent.change(within(panel).getByLabelText(label), { target: { value } });
}
const nilai = (panel: HTMLElement) =>
  ["Pengguna", "Peran"].map((k) => (within(panel).getByLabelText(k) as HTMLSelectElement).value);
const simpan = (panel: HTMLElement) => fireEvent.click(within(panel).getByRole("button", { name: "Simpan" }));

describe("/admin/team-members: daftar dulu", () => {
  it("judul dan penjelas sama saat memuat dan sesudahnya, tanpa formulir", async () => {
    render(<TeamMembersPage />);
    const kepala = () => {
      expect(screen.getByRole("heading", { level: 1, name: "Anggota tim" })).toBeTruthy();
      expect(screen.getByText("Anggota dan perannya di tiap grup tim.")).toBeTruthy();
    };
    kepala();
    expect(screen.getByText("Memuat…")).toBeTruthy();
    await screen.findByText("Andi Pratama");
    kepala();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByLabelText("Pengguna")).toBeNull();
    expect(muatAnggota()).toEqual(["/api/admin/team-groups/3/members"]);

    const [andi, budi] = screen.getAllByRole("listitem");
    expect(within(andi).getByText("Team Lead")).toBeTruthy();
    expect(within(andi).queryByText("Nonaktif")).toBeNull();
    expect(within(budi).getByText("Staf engineer")).toBeTruthy();
    expect(within(budi).getByText("Nonaktif")).toBeTruthy();
    expect(within(budi).getByText("budi@viriya.example")).toBeTruthy();
  });

  it("tidak memuat teks Inggris atau ID teknis, juga saat panel terbuka", async () => {
    await bukaPanel();
    expect(document.body.textContent).not.toMatch(
      /Team (Group|Member)|members?\b|Role|Manager|Add|List|Code|Inactive|Loading|Select|Setup|Endpoint|\buser\b|ID:/i
    );
    expect(document.querySelector('[aria-label="Remove"]')).toBeNull();
  });

  it("saringan Grup tim memuat anggota grup yang dipilih", async () => {
    await bukaHalaman();
    fireEvent.change(screen.getByLabelText("Grup tim"), { target: { value: "4" } });
    expect(await screen.findByText("Citra Dewi")).toBeTruthy();
    expect(within(screen.getByRole("listitem")).getByText("Manajer engineer")).toBeTruthy();
    expect(screen.queryByText("Andi Pratama")).toBeNull();
  });

  it("jawaban grup sebelumnya yang datang terlambat tidak menimpa daftar", async () => {
    let terlambat: (json: unknown) => void = () => {};
    balas = (c) => (c.path.endsWith("/3/members") ? new Promise((resolve) => (terlambat = resolve)) : bawaan(c));
    render(<TeamMembersPage />);
    const saringan = await screen.findByLabelText("Grup tim");
    await waitFor(() => expect(muatAnggota()).toHaveLength(1));
    fireEvent.change(saringan, { target: { value: "4" } });
    await screen.findByText("Citra Dewi");
    await waitFor(async () => terlambat({ members: [ANDI] }));
    expect(screen.queryByText("Andi Pratama")).toBeNull();
    expect(screen.getByText("Citra Dewi")).toBeTruthy();
  });

  it("membedakan kosong dan gagal dimuat", async () => {
    balas = (c) => (c.path.endsWith("/members") ? { members: [] } : bawaan(c));
    render(<TeamMembersPage />);
    expect(await screen.findByText("Belum ada anggota di grup tim ini. Tambah anggota pertama.")).toBeTruthy();
    cleanup();

    balas = gagalBila((c) => c.path.endsWith("/members"), "Server sedang bermasalah.");
    render(<TeamMembersPage />);
    expect((await screen.findByRole("alert")).textContent).toBe("Server sedang bermasalah.");
    expect(screen.getByText("Daftar anggota belum bisa ditampilkan.")).toBeTruthy();
    expect(screen.queryByText(/Belum ada anggota/)).toBeNull();
  });

  it("tanpa grup tim: tombol Tambah nonaktif dengan keterangan", async () => {
    balas = (c) => (c.path === "/api/admin/team-groups" ? [] : bawaan(c));
    render(<TeamMembersPage />);
    expect(await screen.findByText("Pilih grup tim dulu.")).toBeTruthy();
    expect(tombolTambah().disabled).toBe(true);
    expect(screen.getByText("Belum ada grup tim. Tambah dulu di halaman Grup tim.")).toBeTruthy();
  });
});

describe("/admin/team-members: panel Tambah anggota", () => {
  it("hanya staf Viriya yang bisa dipilih; pilihan awal tetap orang pertama dan peran staf", async () => {
    const panel = await bukaPanel();
    const pilihan = within(within(panel).getByLabelText("Pengguna")).getAllByRole("option").map((o) => o.textContent);
    expect(pilihan).toEqual(["Andi Pratama (andi@viriya.example)", "Dina Lestari (dina@viriya.example)"]);
    expect(nilai(panel)).toEqual(["5", "engineer-staff"]);
    const peran = within(within(panel).getByLabelText("Peran")).getAllByRole("option") as HTMLOptionElement[];
    expect(peran.map((o) => o.value)).toEqual(["engineer-staff", "engineer-manager", "team-lead"]);
  });

  it("simpan berhasil: payload tetap, panel tertutup, formulir kembali ke awal, daftar dimuat ulang", async () => {
    const panel = await bukaPanel();
    expect(within(panel).getByText("DBA")).toBeTruthy();
    isi(panel, "Pengguna", "9");
    isi(panel, "Peran", "team-lead");
    simpan(panel);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(kirim("POST")).toEqual([
      { method: "POST", path: "/api/admin/team-groups/3/members", body: { user_id: 9, role: "team-lead" } },
    ]);
    await waitFor(() => expect(muatAnggota()).toHaveLength(2));
    expect(screen.getByRole("status").textContent).toBe("Dina Lestari tersimpan di DBA sebagai Team Lead.");

    fireEvent.click(tombolTambah());
    expect(nilai(screen.getByRole("dialog"))).toEqual(["5", "engineer-staff"]);
  });

  it("orang yang sudah menjadi anggota tetap bisa disimpan untuk mengganti perannya", async () => {
    const panel = await bukaPanel();
    expect(within(panel).getByText("Kalau orang ini sudah menjadi anggota, perannya diganti dengan pilihan di atas.")).toBeTruthy();
    isi(panel, "Peran", "engineer-manager");
    simpan(panel);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(kirim("POST")[0].body).toEqual({ user_id: 5, role: "engineer-manager" });
  });

  it("daftar pengguna gagal dimuat: anggota tetap tampil, panel menjelaskan, Simpan nonaktif", async () => {
    balas = gagalBila((c) => c.path.endsWith("/users/all"), "Gagal.");
    await bukaHalaman();
    fireEvent.click(tombolTambah());
    const panel = screen.getByRole("dialog");
    expect(
      await within(panel).findByText("Daftar pengguna belum bisa dimuat. Muat ulang halaman ini untuk menambah anggota.")
    ).toBeTruthy();
    expect((within(panel).getByRole("button", { name: "Simpan" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("simpan gagal: panel tetap terbuka, pesan di dalam panel, isian tidak hilang", async () => {
    balas = gagalBila((c) => c.method === "POST", "Hanya staf internal.");
    const panel = await bukaPanel();
    isi(panel, "Pengguna", "9");
    isi(panel, "Peran", "team-lead");
    simpan(panel);
    expect((await within(panel).findByRole("alert")).textContent).toBe("Hanya staf internal.");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(nilai(panel)).toEqual(["9", "team-lead"]);
  });

  it("panel tidak bisa ditutup selama menyimpan", async () => {
    let tolak: (e: Error) => void = () => {};
    balas = (c) => (c.method === "POST" ? new Promise((_, reject) => (tolak = reject)) : bawaan(c));
    const panel = await bukaPanel();
    simpan(panel);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeTruthy();
    tolak(new Error("Gagal."));
    expect((await within(panel).findByRole("alert")).textContent).toBe("Gagal.");
  });

  it("sudah tersimpan tetapi daftar gagal dimuat ulang: panel tetap tertutup, galat di halaman", async () => {
    const panel = await bukaPanel();
    balas = gagalBila((c) => c.method === "GET", "Server sedang bermasalah.");
    simpan(panel);
    expect((await screen.findByRole("alert")).textContent).toBe("Server sedang bermasalah.");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Budi Santoso")).toBeTruthy();
  });
});

describe("/admin/team-members: aksi baris", () => {
  it("Keluarkan meminta konfirmasi dulu dan menyebut akibatnya", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await bukaHalaman();
    const keluarkan = screen.getByRole("button", { name: "Keluarkan Budi Santoso" });
    fireEvent.click(keluarkan);
    expect(confirm).toHaveBeenCalledWith(
      "Keluarkan Budi Santoso dari DBA? Tiket yang sedang ditanganinya tetap atas namanya, tetapi mungkin tidak bisa lagi dibukanya. " +
        "Budi Santoso juga tidak lagi dipilih sebagai PIC otomatis di grup tim ini."
    );
    expect(kirim("DELETE")).toEqual([]);

    confirm.mockReturnValue(true);
    fireEvent.click(keluarkan);
    await waitFor(() => expect(muatAnggota()).toHaveLength(2));
    expect(kirim("DELETE")).toEqual([{ method: "DELETE", path: "/api/admin/team-groups/3/members/6" }]);
  });
});
