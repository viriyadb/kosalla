import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const api = vi.hoisted(() => ({
  getOrganizations: vi.fn(),
  getContracts: vi.fn(),
  createContract: vi.fn(),
  updateContract: vi.fn(),
  deleteContract: vi.fn(),
  getContractAttention: vi.fn(),
}));
vi.mock("@/lib/organizations", () => ({ getOrganizations: api.getOrganizations }));
// renewStartDate dan kartu "Kontrak perlu ditindaklanjuti" memakai kode aslinya.
vi.mock("@/lib/contracts", async (orig) => ({ ...(await orig<typeof import("@/lib/contracts")>()), ...api }));

import ContractsPage from "./page";

const kontrak = (id: number, contract_number: string, status: string, end: string) => ({
  id,
  organization_id: 4,
  contract_number,
  start_date: "2020-01-01T00:00:00.000000Z",
  end_date: `${end}T00:00:00.000000Z`,
  status,
  reminder_days_before_end: 60,
  notes: "lama",
});
const KONTRAK = [
  kontrak(41, "KTR-A", "active", "2099-12-31"),
  kontrak(42, "KTR-B", "active", "2021-12-31"), // masih "active" di data, tetapi tanggalnya sudah lewat
  kontrak(43, "KTR-C", "expired", "2099-12-31"),
  kontrak(44, "KTR-D", "terminated", "2099-12-31"),
];

const perhatian = (contract_id: number, orgId: number, name: string, end_date: string, days_left: number, group: string) => ({
  contract_id,
  contract_number: `K-${contract_id}`,
  organization: { id: orgId, name },
  start_date: "2026-01-01",
  end_date,
  days_left,
  group,
  reminder_days: 45,
  followup_status: null,
  followup_label: null,
  followup_note: null,
  followup_at: null,
  followup_by: null,
});
const PERHATIAN = {
  rows: [
    perhatian(8, 4, "PT Sinar Niaga", "2026-12-25", -3, "expired"),
    perhatian(9, 5, "PT Arta Logistik", "2026-12-31", 3, "soon"),
    perhatian(10, 6, "PT Lintas Data", "2027-02-10", 44, "reminder"),
  ],
  counts: { expired: 1, soon: 1, reminder: 1, total: 3 },
};

beforeEach(() => {
  vi.resetAllMocks();
  api.getOrganizations.mockResolvedValue([
    { id: 4, name: "PT Sinar Niaga" },
    { id: 5, name: "PT Arta Logistik" },
  ]);
  api.getContracts.mockResolvedValue({ data: KONTRAK });
  api.getContractAttention.mockResolvedValue(PERHATIAN);
  api.createContract.mockResolvedValue({});
  api.updateContract.mockResolvedValue({});
  api.deleteContract.mockResolvedValue(null);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function bukaHalaman() {
  render(<ContractsPage />);
  await screen.findByText("KTR-A");
  await screen.findByText("PT Lintas Data");
}

async function bukaPanel() {
  await bukaHalaman();
  fireEvent.click(screen.getByRole("button", { name: "Tambah kontrak" }));
  return screen.getByRole("dialog", { name: "Tambah kontrak" });
}

/** Klik Perpanjang di kartu pengingat milik organisasi `nama`, lalu ambil panelnya. */
function perpanjang(nama: string) {
  const baris = screen.getByText(nama).closest("li") as HTMLElement;
  fireEvent.click(within(baris).getByRole("button", { name: "Perpanjang" }));
  return screen.getByRole("dialog", { name: `Perpanjang kontrak ${nama}` });
}

const GAGAL_MUAT_ULANG = "Tersimpan, tetapi daftar gagal dimuat ulang.";
/** Janji yang diselesaikan dari dalam test. */
function tunda<T>() {
  let selesai: (v: T) => void = () => {};
  const janji = new Promise<T>((resolve) => (selesai = resolve));
  return { janji, selesai };
}
const tombol = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

const daftar = () => within(screen.getByRole("list", { name: "Daftar kontrak" }));
const barisKe = (i: number) => daftar().getAllByRole("listitem")[i];
const kolom = (wadah: HTMLElement, label: string) => within(wadah).getByLabelText(label) as HTMLInputElement;
const isi = (wadah: HTMLElement, label: string, value: string) => fireEvent.change(kolom(wadah, label), { target: { value } });
const simpan = (wadah: HTMLElement) => fireEvent.click(within(wadah).getByRole("button", { name: "Simpan" }));

function isiWajib(panel: HTMLElement) {
  isi(panel, "Organisasi", "4");
  isi(panel, "Nomor kontrak", "  KTR-2027-001 ");
  isi(panel, "Tanggal mulai", "2027-01-01");
  isi(panel, "Tanggal akhir", "2027-12-31");
}

describe("/admin/contracts: daftar dulu", () => {
  it("menampilkan daftar tanpa formulir saat dibuka", async () => {
    await bukaHalaman();
    expect(screen.getByRole("heading", { level: 1, name: "Kontrak" })).toBeTruthy();
    expect(screen.getByText("Masa berlaku layanan tiap organisasi.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByLabelText("Nomor kontrak")).toBeNull();
    expect(daftar().getAllByRole("listitem")).toHaveLength(4);
    expect(within(barisKe(0)).getByText("PT Sinar Niaga · 1 Januari 2020 – 31 Desember 2099")).toBeTruthy();
  });

  it("status dan angka statistik dihitung seperti sebelumnya", async () => {
    await bukaHalaman();
    expect([0, 1, 2, 3].map((i) => within(barisKe(i)).getByText(/^(Aktif|Habis|Dihentikan)$/).textContent)).toEqual([
      "Aktif",
      "Habis",
      "Habis",
      "Dihentikan",
    ]);
    const angka = (label: string) => screen.getAllByText(label)[0].previousElementSibling?.textContent;
    expect([angka("Total kontrak"), angka("Aktif"), angka("Belum mulai, habis, atau dihentikan")]).toEqual(["4", "1", "3"]);
  });

  it("lencana dan statistik mengikuti aturan server: belum mulai tidak dihitung aktif, hari terakhir masih aktif", async () => {
    const tanggal = (selisihHari: number) => new Date(Date.now() + selisihHari * 86_400_000).toISOString().slice(0, 10);
    const besok = { ...kontrak(45, "KTR-E", "active", "2099-12-31"), start_date: `${tanggal(1)}T00:00:00.000000Z` };
    const hariTerakhir = kontrak(46, "KTR-F", "active", tanggal(0));
    api.getContracts.mockResolvedValue({ data: [...KONTRAK, besok, hariTerakhir] });
    await bukaHalaman();
    const lencana = (i: number) => within(barisKe(i)).getByText(/^(Aktif|Habis|Dihentikan|Belum mulai)$/);
    expect([0, 1, 2, 3, 4, 5].map((i) => lencana(i).textContent)).toEqual([
      "Aktif",
      "Habis",
      "Habis",
      "Dihentikan",
      "Belum mulai",
      "Aktif",
    ]);
    expect(lencana(4).className).toContain("bg-slate-100 text-slate-700");
    const angka = (label: string) => screen.getAllByText(label)[0].previousElementSibling?.textContent;
    expect([angka("Total kontrak"), angka("Aktif"), angka("Belum mulai, habis, atau dihentikan")]).toEqual(["6", "2", "4"]);

    // Hanya tampilan: pilihan status yang dikirim ke API tidak bertambah.
    fireEvent.click(screen.getByRole("button", { name: "Ubah KTR-E" }));
    const pilihan = kolom(barisKe(4), "Status") as unknown as HTMLSelectElement;
    expect(pilihan.value).toBe("active");
    expect(Array.from(pilihan.options).map((o) => o.value)).toEqual(["active", "expired", "terminated"]);
  });

  it("API dua halaman: kontrak kedua halaman tampil dan Total kontrak menghitung semuanya", async () => {
    const asli = await vi.importActual<typeof import("@/lib/contracts")>("@/lib/contracts");
    api.getContracts.mockImplementation(asli.getContracts);
    localStorage.setItem("kosalla_token", "tok");
    const halaman = [KONTRAK, [kontrak(51, "KTR-HAL-2", "active", "2099-12-31")]];
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const page = Number(new URL(String(url)).searchParams.get("page") ?? 1);
      return Response.json({ data: { data: halaman[page - 1], current_page: page, last_page: 2, total: 5 } });
    });
    await bukaHalaman();
    expect(screen.getByText("KTR-HAL-2")).toBeTruthy();
    const angka = (label: string) => screen.getAllByText(label)[0].previousElementSibling?.textContent;
    expect([angka("Total kontrak"), angka("Aktif")]).toEqual(["5", "2"]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/^Menampilkan/)).toBeNull();
    localStorage.removeItem("kosalla_token");
  });

  it("daftar yang terpotong ditulis apa adanya", async () => {
    api.getContracts.mockResolvedValue({ data: KONTRAK, truncated: true });
    await bukaHalaman();
    expect(screen.getByText("Menampilkan 4 pertama.")).toBeTruthy();
  });

  it("kartu Kontrak perlu ditindaklanjuti tetap di atas daftar dengan isi yang sama", async () => {
    await bukaHalaman();
    const kartu = screen.getByRole("heading", { name: "Kontrak perlu ditindaklanjuti" });
    const list = screen.getByRole("list", { name: "Daftar kontrak" });
    expect(kartu.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // Direkam dari halaman sebelum perubahan dengan data contoh yang sama.
    const isiKartu = screen.getByText("PT Lintas Data").closest("div.space-y-4") as HTMLElement;
    expect(Array.from(isiKartu.querySelectorAll("h3, li")).map((e) => e.textContent)).toEqual([
      "Sudah habis (1)",
      "PT Sinar NiagaK-8 · berakhir 25 Des 2026 · Habis 3 hari laluBelum ada tindak lanjutCatat tindak lanjutPerpanjang",
      "30 hari lagi atau kurang (1)",
      "PT Arta LogistikK-9 · berakhir 31 Des 2026 · 3 hari lagiBelum ada tindak lanjutCatat tindak lanjutPerpanjang",
      "Masuk masa pengingat (1)",
      "PT Lintas DataK-10 · berakhir 10 Feb 2027 · 44 hari lagiBelum ada tindak lanjutCatat tindak lanjutPerpanjang",
    ]);
  });

  it("tidak memuat teks Inggris atau ID teknis, juga saat panel dan ubah-di-tempat terbuka", async () => {
    await bukaPanel();
    fireEvent.click(screen.getByRole("button", { name: "Ubah KTR-A" }));
    expect(document.body.textContent).not.toMatch(
      /Contract|Organization|organization|Create|List|Edit|Delete|Save|Cancel|Loading|Date|Reminder|Notes|[Aa]ctive|[Ee]xpired|terminated|entri|ID:/
    );
    expect(document.querySelector('[aria-label="Delete"]')).toBeNull();
  });

  it("membedakan sedang memuat, kosong, dan gagal dimuat", async () => {
    api.getContracts.mockResolvedValueOnce({ data: [] });
    render(<ContractsPage />);
    expect(screen.getByText("Memuat…")).toBeTruthy();
    expect(await screen.findByText("Belum ada kontrak. Tambah kontrak pertama.")).toBeTruthy();
    cleanup();

    api.getContracts.mockRejectedValueOnce(new Error("Server sedang bermasalah."));
    render(<ContractsPage />);
    expect((await screen.findByRole("alert")).textContent).toBe("Server sedang bermasalah.");
    expect(screen.getByText("Daftar kontrak belum bisa ditampilkan.")).toBeTruthy();
    expect(screen.queryByText(/Belum ada kontrak/)).toBeNull();
  });
});

describe("/admin/contracts: panel Tambah kontrak", () => {
  it("simpan berhasil: payload tetap, panel tertutup, formulir kosong, daftar dan kartu dimuat ulang", async () => {
    const panel = await bukaPanel();
    expect(kolom(panel, "Hari pengingat").value).toBe("90");
    isiWajib(panel);
    isi(panel, "Status", "expired");
    isi(panel, "Hari pengingat", "30");
    isi(panel, "Catatan (opsional)", "  PO 12  ");
    simpan(panel);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.createContract.mock.calls).toEqual([
      [
        {
          organization_id: 4,
          contract_number: "KTR-2027-001",
          start_date: "2027-01-01",
          end_date: "2027-12-31",
          status: "expired",
          reminder_days_before_end: 30,
          notes: "PO 12",
        },
      ],
    ]);
    await waitFor(() => expect(api.getContracts).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(api.getContractAttention).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("status").textContent).toBe("KTR-2027-001 untuk PT Sinar Niaga berhasil ditambahkan.");

    fireEvent.click(screen.getByRole("button", { name: "Tambah kontrak" }));
    const baru = screen.getByRole("dialog");
    const label = ["Organisasi", "Nomor kontrak", "Tanggal mulai", "Tanggal akhir", "Status", "Hari pengingat", "Catatan (opsional)"];
    expect(label.map((l) => kolom(baru, l).value)).toEqual(["", "", "", "", "active", "90", ""]);
  });

  it("nilai bawaan: status active, pengingat 90, catatan kosong dikirim sebagai null", async () => {
    const panel = await bukaPanel();
    isiWajib(panel);
    simpan(panel);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.createContract).toHaveBeenCalledWith({
      organization_id: 4,
      contract_number: "KTR-2027-001",
      start_date: "2027-01-01",
      end_date: "2027-12-31",
      status: "active",
      reminder_days_before_end: 90,
      notes: null,
    });
  });

  it("Perpanjang membuka panel terisi: organisasi, mulai sehari setelah kontrak lama, hari pengingat lama", async () => {
    await bukaHalaman();
    const panel = perpanjang("PT Arta Logistik");
    expect(["Organisasi", "Nomor kontrak", "Tanggal mulai", "Tanggal akhir", "Hari pengingat"].map((l) => kolom(panel, l).value)).toEqual([
      "5",
      "",
      "2027-01-01",
      "",
      "45",
    ]);
    isi(panel, "Nomor kontrak", "  KTR-2027-001 ");
    isi(panel, "Tanggal akhir", "2027-12-31");
    isi(panel, "Catatan (opsional)", "  PO 12  ");
    simpan(panel);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.createContract.mock.calls).toEqual([
      [
        {
          organization_id: 5,
          contract_number: "KTR-2027-001",
          start_date: "2027-01-01",
          end_date: "2027-12-31",
          status: "active",
          reminder_days_before_end: 45,
          notes: "PO 12",
        },
      ],
    ]);
  });

  it("Perpanjang mulai dari formulir bersih: sisa isian yang dibatalkan tidak ikut tersimpan", async () => {
    const lama = await bukaPanel();
    isiWajib(lama);
    isi(lama, "Status", "terminated");
    isi(lama, "Catatan (opsional)", "catatan organisasi lain");
    fireEvent.click(within(lama).getByRole("button", { name: "Batal" }));

    const panel = perpanjang("PT Arta Logistik");
    expect([kolom(panel, "Status").value, kolom(panel, "Catatan (opsional)").value]).toEqual(["active", ""]);
    isi(panel, "Nomor kontrak", "KTR-2027-002");
    isi(panel, "Tanggal akhir", "2027-12-31");
    simpan(panel);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.createContract.mock.calls).toEqual([
      [
        {
          organization_id: 5,
          contract_number: "KTR-2027-002",
          start_date: "2027-01-01",
          end_date: "2027-12-31",
          status: "active",
          reminder_days_before_end: 45,
          notes: null,
        },
      ],
    ]);
    expect(screen.getByRole("status").textContent).toBe("KTR-2027-002 untuk PT Arta Logistik berhasil ditambahkan.");
  });

  it("Tambah kontrak selalu bersih, juga setelah Perpanjang yang dibatalkan", async () => {
    await bukaHalaman();
    const lama = perpanjang("PT Arta Logistik");
    isi(lama, "Nomor kontrak", "KTR-X");
    isi(lama, "Tanggal akhir", "2027-12-31");
    fireEvent.click(within(lama).getByRole("button", { name: "Batal" }));

    fireEvent.click(screen.getByRole("button", { name: "Tambah kontrak" }));
    const panel = screen.getByRole("dialog", { name: "Tambah kontrak" });
    const label = ["Organisasi", "Nomor kontrak", "Tanggal mulai", "Tanggal akhir", "Status", "Hari pengingat", "Catatan (opsional)"];
    expect(label.map((l) => kolom(panel, l).value)).toEqual(["", "", "", "", "active", "90", ""]);
  });

  it("judul panel Perpanjang mengikuti organisasi yang dipilih", async () => {
    await bukaHalaman();
    const panel = perpanjang("PT Arta Logistik");
    isi(panel, "Organisasi", "4");
    expect(screen.getByRole("dialog", { name: "Perpanjang kontrak PT Sinar Niaga" })).toBeTruthy();
  });

  it("fokus awal: Nomor kontrak saat Perpanjang, Organisasi saat Tambah kontrak", async () => {
    await bukaHalaman();
    const panel = perpanjang("PT Arta Logistik");
    expect(document.activeElement).toBe(kolom(panel, "Nomor kontrak"));
    fireEvent.click(within(panel).getByRole("button", { name: "Batal" }));

    fireEvent.click(screen.getByRole("button", { name: "Tambah kontrak" }));
    expect(document.activeElement).toBe(kolom(screen.getByRole("dialog"), "Organisasi"));
  });

  it("Perpanjang baru bisa dipakai setelah daftar organisasi selesai dimuat", async () => {
    const orgs = tunda<unknown>();
    const kontrakTertunda = tunda<unknown>();
    api.getOrganizations.mockReturnValue(orgs.janji);
    api.getContracts.mockReturnValue(kontrakTertunda.janji);
    render(<ContractsPage />);
    await screen.findByText("PT Lintas Data");
    const semua = () => screen.getAllByRole("button", { name: "Perpanjang" }) as HTMLButtonElement[];
    expect(semua().map((b) => b.disabled)).toEqual([true, true, true]);
    fireEvent.click(semua()[0]);
    expect(screen.queryByRole("dialog")).toBeNull();

    orgs.selesai([{ id: 4, name: "PT Sinar Niaga" }]);
    await waitFor(() => expect(semua().map((b) => b.disabled)).toEqual([false, false, false]));
  });

  it("Hari pengingat kosong ditolak; angka 0 yang diketik tetap dikirim", async () => {
    const panel = await bukaPanel();
    isiWajib(panel);
    isi(panel, "Hari pengingat", "");
    simpan(panel);
    expect(within(panel).getByText("Hari pengingat wajib diisi.")).toBeTruthy();
    expect(api.createContract).not.toHaveBeenCalled();

    isi(panel, "Hari pengingat", "0");
    simpan(panel);
    await waitFor(() => expect(api.createContract).toHaveBeenCalledTimes(1));
    expect(api.createContract.mock.calls[0][0].reminder_days_before_end).toBe(0);
  });

  it("isian wajib yang kosong ditandai di kolomnya tanpa memanggil API", async () => {
    const panel = await bukaPanel();
    simpan(panel);
    for (const pesan of [
      "Pilih organisasi dulu.",
      "Nomor kontrak wajib diisi.",
      "Tanggal mulai wajib diisi.",
      "Tanggal akhir wajib diisi.",
    ]) {
      expect(within(panel).getByText(pesan)).toBeTruthy();
    }
    expect(within(panel).getByRole("alert").textContent).toBe("Periksa isian yang ditandai.");
    expect(api.createContract).not.toHaveBeenCalled();
  });

  it("ditolak server per kolom: pesan di bawah kolomnya, isian tidak hilang", async () => {
    api.createContract.mockRejectedValue(
      Object.assign(new Error("Isian salah."), { errors: { end_date: ["Tanggal akhir tidak boleh sebelum tanggal mulai."] } })
    );
    const panel = await bukaPanel();
    isiWajib(panel);
    simpan(panel);
    expect(await within(panel).findByText("Tanggal akhir tidak boleh sebelum tanggal mulai.")).toBeTruthy();
    expect(within(panel).getByRole("alert").textContent).toBe("Periksa isian yang ditandai.");
    expect(kolom(panel, "Tanggal akhir").value).toBe("2027-12-31");
  });

  it("simpan gagal: panel tetap terbuka, pesan di dalam panel, isian tidak hilang", async () => {
    api.createContract.mockRejectedValue(new Error("Server sedang bermasalah."));
    const panel = await bukaPanel();
    isiWajib(panel);
    simpan(panel);
    expect((await within(panel).findByRole("alert")).textContent).toBe("Server sedang bermasalah.");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(kolom(panel, "Nomor kontrak").value).toBe("  KTR-2027-001 ");
  });

  it("selama menyimpan panel tidak bisa ditutup dan tidak terkirim dua kali", async () => {
    let tolak: (e: Error) => void = () => {};
    api.createContract.mockReturnValue(new Promise((_, reject) => (tolak = reject)));
    const panel = await bukaPanel();
    isiWajib(panel);
    simpan(panel);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.submit(panel.querySelector("form") as HTMLFormElement);
    expect(api.createContract).toHaveBeenCalledTimes(1);
    tolak(new Error("Gagal."));
    expect((await within(panel).findByRole("alert")).textContent).toBe("Gagal.");
  });

  it("sudah tersimpan tetapi daftar gagal dimuat ulang: panel tetap tertutup, galat di halaman", async () => {
    const panel = await bukaPanel();
    api.getContracts.mockRejectedValue(new Error("Server sedang bermasalah."));
    isiWajib(panel);
    simpan(panel);
    expect((await screen.findByRole("alert")).textContent).toBe(GAGAL_MUAT_ULANG);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("KTR-A")).toBeTruthy();
  });
});

describe("/admin/contracts: aksi baris", () => {
  it("Ubah tanpa mengganti apa pun mengirim payload yang sama seperti sebelumnya", async () => {
    await bukaHalaman();
    fireEvent.click(screen.getByRole("button", { name: "Ubah KTR-A" }));
    simpan(barisKe(0));
    await waitFor(() => expect(api.getContracts).toHaveBeenCalledTimes(2));
    expect(api.updateContract.mock.calls).toEqual([
      [
        41,
        {
          contract_number: "KTR-A",
          start_date: "2020-01-01",
          end_date: "2099-12-31",
          status: "active",
          reminder_days_before_end: 60,
          notes: "lama",
        },
      ],
    ]);
    await waitFor(() => expect(api.getContractAttention).toHaveBeenCalledTimes(2));
  });

  it("Ubah menyimpan semua kolom", async () => {
    await bukaHalaman();
    fireEvent.click(screen.getByRole("button", { name: "Ubah KTR-A" }));
    const baris = barisKe(0);
    isi(baris, "Nomor kontrak", " KTR-A2 ");
    isi(baris, "Tanggal mulai", "2026-02-01");
    isi(baris, "Tanggal akhir", "2027-01-31");
    isi(baris, "Status", "terminated");
    isi(baris, "Hari pengingat", "15");
    isi(baris, "Catatan", " ");
    simpan(baris);
    await waitFor(() => expect(screen.queryByLabelText("Nomor kontrak")).toBeNull());
    expect(api.updateContract).toHaveBeenCalledWith(41, {
      contract_number: "KTR-A2",
      start_date: "2026-02-01",
      end_date: "2027-01-31",
      status: "terminated",
      reminder_days_before_end: 15,
      notes: null,
    });
  });

  it("Ubah gagal: isian tetap ada dengan pesan di barisnya; Batal mengembalikan baris", async () => {
    api.updateContract.mockRejectedValue(new Error("Nomor kontrak sudah dipakai."));
    await bukaHalaman();
    fireEvent.click(screen.getByRole("button", { name: "Ubah KTR-A" }));
    isi(barisKe(0), "Nomor kontrak", "KTR-B");
    simpan(barisKe(0));
    expect((await within(barisKe(0)).findByRole("alert")).textContent).toBe("Nomor kontrak sudah dipakai.");
    expect(kolom(barisKe(0), "Nomor kontrak").value).toBe("KTR-B");
    fireEvent.click(within(barisKe(0)).getByRole("button", { name: "Batal" }));
    expect(screen.getByText("KTR-A")).toBeTruthy();
  });

  it("Ubah: Hari pengingat kosong ditolak; angka 0 yang diketik tetap dikirim", async () => {
    await bukaHalaman();
    fireEvent.click(tombol("Ubah KTR-A"));
    isi(barisKe(0), "Hari pengingat", "");
    simpan(barisKe(0));
    expect(within(barisKe(0)).getByRole("alert").textContent).toBe("Hari pengingat wajib diisi.");
    expect(api.updateContract).not.toHaveBeenCalled();

    isi(barisKe(0), "Hari pengingat", "0");
    simpan(barisKe(0));
    await waitFor(() => expect(api.updateContract).toHaveBeenCalledTimes(1));
    expect(api.updateContract.mock.calls[0][1].reminder_days_before_end).toBe(0);
  });

  it("Ubah: tombol dikunci selama menyimpan dan selama daftar dimuat ulang, lalu pesan berhasil", async () => {
    const kirim = tunda<unknown>();
    const muat = tunda<unknown>();
    await bukaHalaman();
    api.updateContract.mockReturnValue(kirim.janji);
    api.getContracts.mockReturnValue(muat.janji);
    fireEvent.click(tombol("Ubah KTR-A"));
    isi(barisKe(0), "Nomor kontrak", " KTR-A2 ");
    simpan(barisKe(0));

    const menyimpan = within(barisKe(0)).getByRole("button", { name: "Menyimpan…" }) as HTMLButtonElement;
    expect(menyimpan.disabled).toBe(true);
    expect((within(barisKe(0)).getByRole("button", { name: "Batal" }) as HTMLButtonElement).disabled).toBe(true);
    expect([tombol("Ubah KTR-B").disabled, tombol("Hapus KTR-B").disabled]).toEqual([true, true]);
    fireEvent.click(menyimpan);
    expect(api.updateContract).toHaveBeenCalledTimes(1);

    kirim.selesai({});
    await waitFor(() => expect(api.getContracts).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("status").textContent).toBe("KTR-A2 berhasil diubah.");
    expect([tombol("Ubah KTR-A2").disabled, tombol("Hapus KTR-A2").disabled, tombol("Ubah KTR-B").disabled]).toEqual([true, true, true]);

    muat.selesai({ data: KONTRAK });
    await waitFor(() => expect(tombol("Ubah KTR-A").disabled).toBe(false));
    expect(tombol("Hapus KTR-B").disabled).toBe(false);
  });

  it("Ubah tersimpan tetapi daftar gagal dimuat ulang: baris memakai data yang baru disimpan, bukan data lama", async () => {
    await bukaHalaman();
    api.getContracts.mockRejectedValue(new Error("Server sedang bermasalah."));
    fireEvent.click(tombol("Ubah KTR-A"));
    isi(barisKe(0), "Nomor kontrak", "KTR-A2");
    isi(barisKe(0), "Tanggal akhir", "2030-01-31");
    simpan(barisKe(0));
    expect((await screen.findByRole("alert")).textContent).toBe(GAGAL_MUAT_ULANG);
    expect(screen.getByRole("status").textContent).toBe("KTR-A2 berhasil diubah.");
    fireEvent.click(tombol("Ubah KTR-A2"));
    expect(kolom(barisKe(0), "Tanggal akhir").value).toBe("2030-01-31");
  });

  it("Hapus: tombol baris dikunci sampai daftar selesai dimuat ulang, lalu pesan berhasil", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const hapus = tunda<unknown>();
    const muat = tunda<unknown>();
    await bukaHalaman();
    api.deleteContract.mockReturnValue(hapus.janji);
    api.getContracts.mockReturnValue(muat.janji);
    fireEvent.click(tombol("Hapus KTR-B"));
    expect([tombol("Hapus KTR-B").disabled, tombol("Ubah KTR-A").disabled]).toEqual([true, true]);

    hapus.selesai(null);
    await waitFor(() => expect(api.getContracts).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("status").textContent).toBe("KTR-B berhasil dihapus.");
    expect(tombol("Ubah KTR-A").disabled).toBe(true);

    muat.selesai({ data: [KONTRAK[0]] });
    await waitFor(() => expect(tombol("Ubah KTR-A").disabled).toBe(false));
  });

  it("Hapus berhasil tetapi daftar gagal dimuat ulang: barisnya tetap hilang", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    await bukaHalaman();
    api.getContracts.mockRejectedValue(new Error("Server sedang bermasalah."));
    fireEvent.click(tombol("Hapus KTR-B"));
    expect((await screen.findByRole("alert")).textContent).toBe(GAGAL_MUAT_ULANG);
    expect(screen.queryByText("KTR-B")).toBeNull();
    expect(tombol("Ubah KTR-A").disabled).toBe(false);
  });

  it("Hapus ditolak server: tombol aktif lagi dan daftar tetap ada", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    api.deleteContract.mockRejectedValue(new Error("Tidak bisa dihapus."));
    await bukaHalaman();
    fireEvent.click(tombol("Hapus KTR-B"));
    expect((await screen.findByRole("alert")).textContent).toBe("Tidak bisa dihapus.");
    expect(tombol("Hapus KTR-B").disabled).toBe(false);
  });

  it("Hapus meminta konfirmasi dulu dan menyebut akibatnya", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await bukaHalaman();
    const hapus = screen.getByRole("button", { name: "Hapus KTR-B" });
    fireEvent.click(hapus);
    expect(confirm).toHaveBeenCalledWith(
      "Hapus KTR-B milik PT Sinar Niaga? Tindakan ini tidak bisa dibatalkan. Catatan tindak lanjutnya ikut terhapus. Tanpa kontrak aktif lain, customer organisasi ini tidak bisa membuat tiket baru. Pengumuman dan pengingat kontrak untuk organisasi ini juga berhenti muncul bila tidak ada kontrak aktif lain."
    );
    expect(api.deleteContract).not.toHaveBeenCalled();

    confirm.mockReturnValue(true);
    fireEvent.click(hapus);
    await waitFor(() => expect(api.getContracts).toHaveBeenCalledTimes(2));
    expect(api.deleteContract).toHaveBeenCalledWith(42);
    await waitFor(() => expect(api.getContractAttention).toHaveBeenCalledTimes(2));
  });
});
