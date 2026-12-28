import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

const session = vi.hoisted(() => ({ value: { loading: false, user: { master_role_id: 3 } as { master_role_id: number } | null } }));
vi.mock("@/hooks/useClientSession", () => ({ useClientSession: () => session.value }));
vi.mock("@/components/portal/tickets/CustomerTicketList", () => ({ default: () => <p>daftar customer</p> }));
vi.mock("@/components/portal/ReportPdfDialog", () => ({ ReportPdfDialog: ({ open }: { open: boolean }) => (open ? <p>dialog PDF</p> : null) }));
vi.mock("@/lib/api", () => ({ apiFetch: vi.fn().mockResolvedValue({ data: [], last_page: 1, user: { master_role_id: 2 } }) }));

import TicketHistoryPage from "./page";
import { apiFetch } from "@/lib/api";

beforeEach(() => {
  session.value = { loading: false, user: { master_role_id: 3 } };
});
afterEach(() => cleanup());

describe("/portal/tickets", () => {
  it("customer melihat Tiket saya gaya baru", () => {
    render(<TicketHistoryPage />);
    expect(screen.getByText("daftar customer")).toBeTruthy();
  });

  it.each([1, 2])("peran %i melihat daftar tiket staf", async (master_role_id) => {
    session.value = { loading: false, user: { master_role_id } };
    render(<TicketHistoryPage />);
    expect(screen.queryByText("daftar customer")).toBeNull();
    expect(await screen.findByPlaceholderText("Cari nomor atau judul tiket")).toBeTruthy();
  });

  it.each([{ user: null }, { user: { master_role_id: 9 } }])("sesi tidak dikenali (%o): pesan dan Muat ulang, tanpa daftar apa pun", ({ user }) => {
    vi.mocked(apiFetch).mockClear();
    session.value = { loading: false, user };
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    try {
      render(<TicketHistoryPage />);
      expect(screen.getByRole("alert").textContent).toContain("Sesi tidak bisa dimuat. Muat ulang halaman ini.");
      expect(document.body.textContent).not.toMatch(/SLA|PIC/);
      expect(screen.queryByText("daftar customer")).toBeNull();
      expect(screen.queryByPlaceholderText("Cari nomor atau judul tiket")).toBeNull();
      expect(apiFetch).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
      expect(reload).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("/portal/tickets staf: pilihan tahun", () => {
  const ticket = { id: 1, ticket_number: "TCK-1", subject: "Gateway", status: "open", created_at: "2026-02-01T03:00:00Z" };
  const organizations = [{ id: 1, name: "PT Satu" }, { id: 2, name: "PT Dua" }];
  type Reply = Record<string, unknown> | Promise<Record<string, unknown>>;

  /** Jawaban API tiruan; `reply` menerima query tiap panggilan daftar/angka. */
  function mockApi(reply: (qs: URLSearchParams) => Reply) {
    vi.mocked(apiFetch).mockReset();
    vi.mocked(apiFetch).mockImplementation((async (path: string) => {
      if (!path.startsWith("/portal/tickets?")) return { user: { master_role_id: 2 } };
      return { data: [ticket], last_page: 3, organizations, ...(await reply(new URLSearchParams(path.split("?")[1]))) };
    }) as typeof apiFetch);
  }
  const queries = () =>
    vi.mocked(apiFetch).mock.calls
      .map(([path]) => String(path))
      .filter((path) => path.startsWith("/portal/tickets?"))
      .map((path) => new URLSearchParams(path.split("?")[1]));
  const lastList = () => queries().filter((qs) => qs.get("per_page") !== "500").at(-1)!;
  const lastStats = () => queries().filter((qs) => qs.get("per_page") === "500").at(-1)!;
  const yearSelect = () => screen.getByLabelText("Tahun") as HTMLSelectElement;
  const labels = () => Array.from(yearSelect().options).map((o) => o.text);

  beforeEach(() => {
    session.value = { loading: false, user: { master_role_id: 2 } };
  });

  it("berisi tahun dari API, bawaan Semua tahun, dan awalnya tidak mengirim year", async () => {
    mockApi(() => ({ years: [2027, 2026] }));
    render(<TicketHistoryPage />);

    await waitFor(() => expect(labels()).toEqual(["Semua tahun", "2027", "2026"]));
    expect(yearSelect().selectedOptions[0].text).toBe("Semua tahun");
    expect(queries().length).toBeGreaterThanOrEqual(2);
    expect(queries().some((qs) => qs.has("year"))).toBe(false);
    // tepat setelah pilihan organisasi, gaya sama
    const org = screen.getByDisplayValue("Semua organisasi");
    expect(org.nextElementSibling).toBe(yearSelect());
    expect(yearSelect().className).toBe(org.className);
  });

  it("mengirim year ke daftar dan angka lalu kembali ke halaman 1; Semua tahun menghapusnya", async () => {
    mockApi(() => ({ years: [2027, 2026] }));
    render(<TicketHistoryPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Halaman berikutnya" }));
    await waitFor(() => expect(lastList().get("page")).toBe("2"));
    await screen.findByText("2 / 3");

    fireEvent.change(yearSelect(), { target: { value: "2026" } });
    await waitFor(() => expect(lastStats().get("year")).toBe("2026"));
    expect(lastList().get("year")).toBe("2026");
    expect(lastList().get("page")).toBe("1");
    expect(await screen.findByText("1 / 3")).toBeTruthy();

    fireEvent.change(yearSelect(), { target: { value: "" } });
    await waitFor(() => expect(lastStats().has("year")).toBe(false));
    expect(lastList().has("year")).toBe(false);
  });

  it("tahun yang tidak ada lagi setelah ganti organisasi kembali ke Semua tahun dan memuat ulang", async () => {
    mockApi((qs) => ({ years: qs.get("org_id") === "2" ? [2027, 2026] : [2026, 2025] }));
    render(<TicketHistoryPage />);
    await waitFor(() => expect(labels()).toContain("2025"));
    fireEvent.change(yearSelect(), { target: { value: "2025" } });
    await waitFor(() => expect(lastList().get("year")).toBe("2025"));
    await screen.findByText("Gateway");

    fireEvent.change(screen.getByDisplayValue("Semua organisasi"), { target: { value: "2" } });

    await waitFor(() => expect(labels()).toEqual(["Semua tahun", "2027", "2026"]));
    expect(yearSelect().value).toBe("");
    await waitFor(() => expect(lastList().has("year")).toBe(false));
    expect(lastList().get("org_id")).toBe("2");
    expect(lastStats().has("year")).toBe(false);
    expect(lastStats().get("org_id")).toBe("2");
  });

  it("jawaban tanpa years hanya memberi Semua tahun", async () => {
    mockApi(() => ({}));
    render(<TicketHistoryPage />);
    await screen.findByText("Gateway");
    expect(labels()).toEqual(["Semua tahun"]);
  });

  it("angka semua tahun yang datang terlambat tidak menimpa angka tahun terpilih", async () => {
    let releaseOld: (v: Record<string, unknown>) => void = () => {};
    const old = new Promise<Record<string, unknown>>((resolve) => (releaseOld = resolve));
    mockApi((qs) => {
      if (qs.get("per_page") === "500" && !qs.has("year")) return old;
      return { years: [2026] };
    });
    render(<TicketHistoryPage />);
    await waitFor(() => expect(labels()).toContain("2026"));
    fireEvent.change(yearSelect(), { target: { value: "2026" } });
    const openCard = () => screen.getByText("Tiket terbuka").previousElementSibling?.textContent;
    await waitFor(() => expect(openCard()).toBe("1"));

    releaseOld({ data: [ticket, { ...ticket, id: 2 }, { ...ticket, id: 3 }] });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(openCard()).toBe("1");
  });

  it("25 tiket per halaman; Berikutnya membuka tiket 26-50 dan menulis rentangnya", async () => {
    const rows = (from: number, n: number) => Array.from({ length: n }, (_, i) => ({ ...ticket, id: from + i, ticket_number: `TCK-${from + i}` }));
    mockApi((qs) => {
      const page = Number(qs.get("page") ?? 1);
      return { years: [2026], total: 60, last_page: 3, data: rows((page - 1) * 25 + 1, page === 3 ? 10 : 25) };
    });
    render(<TicketHistoryPage />);

    expect(await screen.findByText("1–25 dari 60 tiket")).toBeTruthy();
    expect(lastList().get("per_page")).toBe("25");
    expect(screen.getByText("1 / 3")).toBeTruthy();
    const prev = () => screen.getByRole("button", { name: "Halaman sebelumnya" }) as HTMLButtonElement;
    const next = () => screen.getByRole("button", { name: "Halaman berikutnya" }) as HTMLButtonElement;
    expect(prev().disabled).toBe(true);

    fireEvent.click(next());
    expect(await screen.findByText("26–50 dari 60 tiket")).toBeTruthy();
    expect(lastList().get("page")).toBe("2");
    expect(screen.getByText("TCK-26")).toBeTruthy();

    fireEvent.click(next());
    expect(await screen.findByText("51–60 dari 60 tiket")).toBeTruthy();
    expect(next().disabled).toBe(true);

    fireEvent.click(prev());
    expect(await screen.findByText("26–50 dari 60 tiket")).toBeTruthy();
  });

  it("mengganti jumlah baris kembali ke halaman 1", async () => {
    mockApi(() => ({ years: [2026], total: 60, last_page: 3 }));
    render(<TicketHistoryPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Halaman berikutnya" }));
    await waitFor(() => expect(lastList().get("page")).toBe("2"));

    const show = (await screen.findByLabelText("Tampilkan")) as HTMLSelectElement;
    expect(Array.from(show.options).map((o) => o.value)).toEqual(["10", "25", "50", "100"]);
    fireEvent.change(show, { target: { value: "50" } });
    await waitFor(() => expect(lastList().get("per_page")).toBe("50"));
    expect(lastList().get("page")).toBe("1");
  });

  it("satu halaman saja: rentang tetap tertulis, tombol halaman tidak ada", async () => {
    mockApi(() => ({ years: [2026], total: 1, last_page: 1 }));
    render(<TicketHistoryPage />);
    expect(await screen.findByText("1–1 dari 1 tiket")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Halaman berikutnya" })).toBeNull();
  });

  // Angka kartu adalah saudara tepat sebelum labelnya.
  const card = (label: string) =>
    screen.getAllByText(label).map((el) => el.previousElementSibling?.textContent).find((text) => text != null);
  const tabCount = (name: RegExp) => screen.getByRole("button", { name }).textContent;

  it("angka terbuka, ditutup, dan tab memakai hitungan API, bukan jumlah baris yang terpotong 100", async () => {
    mockApi((qs) =>
      qs.get("per_page") === "500"
        ? { years: [2026], stage_counts: { berjalan: 180, selesai: 70, semua: 250 } }
        : { years: [2026] },
    );
    render(<TicketHistoryPage />);
    await waitFor(() => expect(card("Tiket terbuka")).toBe("180"));
    expect(card("Tiket ditutup")).toBe("70");
    expect(tabCount(/^Semua/)).toBe("Semua 250");
    expect(tabCount(/^Berjalan/)).toBe("Berjalan 180");
    expect(tabCount(/^Selesai/)).toBe("Selesai 70");
    expect(screen.getByText("180 tiket berjalan, 70 selesai.")).toBeTruthy();
  });

  it("angka gagal dimuat: kartu bertanda strip dan hitungan tab disembunyikan, bukan angka tahun sebelumnya", async () => {
    mockApi((qs) => {
      if (qs.get("per_page") === "500" && qs.has("year")) return Promise.reject(new Error("putus"));
      return { years: [2026] };
    });
    render(<TicketHistoryPage />);
    await waitFor(() => expect(card("Tiket terbuka")).toBe("1"));
    fireEvent.change(yearSelect(), { target: { value: "2026" } });
    await waitFor(() => expect(card("Tiket terbuka")).toBe("–"));
    expect(card("Tiket ditutup")).toBe("–");
    expect(card("Rata-rata balasan pertama")).toBe("–");
    expect(tabCount(/^Semua/)).toBe("Semua");
    expect(screen.queryByText(/tiket berjalan/)).toBeNull();

    fireEvent.change(yearSelect(), { target: { value: "" } });
    await waitFor(() => expect(card("Tiket terbuka")).toBe("1"));
    expect(tabCount(/^Semua/)).toBe("Semua 1");
  });

  it("tombol tahap mengirim stage dan kembali ke halaman 1; Semua menghapusnya", async () => {
    mockApi(() => ({ years: [2026], total: 60 }));
    const { container } = render(<TicketHistoryPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Halaman berikutnya" }));
    await waitFor(() => expect(lastList().get("page")).toBe("2"));

    fireEvent.click(screen.getByRole("button", { name: /^Berjalan/ }));
    await waitFor(() => expect(lastList().get("stage")).toBe("berjalan"));
    expect(lastList().get("page")).toBe("1");
    fireEvent.click(screen.getByRole("button", { name: /^Selesai/ }));
    await waitFor(() => expect(lastList().get("stage")).toBe("selesai"));
    fireEvent.click(screen.getByRole("button", { name: /^Semua/ }));
    await waitFor(() => expect(lastList().has("stage")).toBe(false));
    expect(queries().some((qs) => qs.has("status"))).toBe(false);
    expect(container.querySelector("table")).toBeNull();
  });

  it("jawaban tahap lama yang terlambat tidak menimpa daftar tahap terpilih", async () => {
    let releaseOld: (v: Record<string, unknown>) => void = () => {};
    const old = new Promise<Record<string, unknown>>((resolve) => (releaseOld = resolve));
    mockApi((qs) => (qs.get("stage") === "berjalan" ? old : { years: [2026] }));
    render(<TicketHistoryPage />);
    await screen.findByText("Gateway");
    fireEvent.click(screen.getByRole("button", { name: /^Berjalan/ }));
    await waitFor(() => expect(lastList().get("stage")).toBe("berjalan"));
    fireEvent.click(screen.getByRole("button", { name: /^Selesai/ }));
    await screen.findByText("Gateway");

    releaseOld({ data: [{ ...ticket, subject: "Jawaban lama" }] });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByText("Jawaban lama")).toBeNull();
    expect(screen.getByText("Gateway")).toBeTruthy();
  });

  const lists = () => queries().filter((qs) => qs.get("per_page") !== "500");
  const type = (value: string) => fireEvent.change(screen.getByLabelText("Cari tiket"), { target: { value } });
  const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  describe("satu aksi = satu permintaan daftar", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    async function open(reply: (qs: URLSearchParams) => Reply) {
      mockApi(reply);
      render(<TicketHistoryPage />);
      await tick(0);
      expect(lists()).toHaveLength(1);
    }
    async function toPage2() {
      fireEvent.click(screen.getByRole("button", { name: "Halaman berikutnya" }));
      await tick(0);
      expect(lists()).toHaveLength(2);
      expect(lastList().get("page")).toBe("2");
    }

    it("mengetik mencari di server dari halaman 1 setelah jeda; mengosongkan memuat ulang tanpa q", async () => {
      await open((qs) => ({ years: [2026], data: [qs.get("q") ? { ...ticket, id: 9, subject: "Dari halaman lain" } : ticket] }));
      await toPage2();

      type("gud");
      await tick(200);
      type("gudang");
      await tick(299);
      expect(lists()).toHaveLength(2);
      await tick(1);
      expect(lists()).toHaveLength(3);
      expect(lastList().get("q")).toBe("gudang");
      expect(lastList().get("page")).toBe("1");
      // baris = jawaban API, tidak disaring lagi di klien
      expect(screen.getByText("Dari halaman lain")).toBeTruthy();
      expect(screen.getByText("1 / 3")).toBeTruthy();

      type("");
      await tick(300);
      expect(lists()).toHaveLength(4);
      expect(lastList().has("q")).toBe(false);
      expect(screen.getByText("Gateway")).toBeTruthy();
    });

    it("aksi lain sebelum jeda habis membawa kata cari dan tidak disusul permintaan kedua", async () => {
      await open(() => ({ years: [2026] }));
      type("gudang");
      fireEvent.click(screen.getByRole("button", { name: "Halaman berikutnya" }));
      await tick(1000);
      expect(lists()).toHaveLength(2);
      expect(lastList().get("q")).toBe("gudang");
      // halaman 2 milik daftar lama; kata cari baru mulai dari halaman 1
      expect(lastList().get("page")).toBe("1");
      expect(screen.getByText("1 / 3")).toBeTruthy();
    });

    it("jawaban pencarian lama yang terlambat dibuang", async () => {
      let releaseOld: (v: Record<string, unknown>) => void = () => {};
      const old = new Promise<Record<string, unknown>>((resolve) => (releaseOld = resolve));
      await open((qs) => (qs.get("q") === "lama" ? old : { years: [2026] }));
      type("lama");
      await tick(300);
      type("baru");
      await tick(300);
      expect(lastList().get("q")).toBe("baru");
      releaseOld({ data: [{ ...ticket, subject: "Jawaban lama" }] });
      await tick(0);
      expect(screen.queryByText("Jawaban lama")).toBeNull();
      expect(screen.getByText("Gateway")).toBeTruthy();
    });

    it("ganti organisasi dari halaman 2 kembali ke halaman 1; organization dari jawaban tidak memicu muat ulang", async () => {
      await open((qs) => ({ years: [2026], organization: qs.get("org_id") === "2" ? organizations[1] : null }));
      await toPage2();
      fireEvent.change(screen.getByLabelText("Organisasi"), { target: { value: "2" } });
      await tick(1000);
      expect(lists()).toHaveLength(3);
      expect(lastList().get("org_id")).toBe("2");
      expect(lastList().get("page")).toBe("1");
      expect(lastStats().get("org_id")).toBe("2");
      expect(queries()).toHaveLength(5);
    });

    it("superadmin: organisasi bawaan dari jawaban pertama tidak memicu muat ulang", async () => {
      await open(() => ({ years: [2026], organizations: [], organization: organizations[0] }));
      await tick(1000);
      expect(screen.getByText("PT Satu")).toBeTruthy();
      expect(queries()).toHaveLength(2);
    });

    it("Berikutnya dan jumlah baris tetap bekerja selagi angka belum selesai dimuat", async () => {
      await open((qs) => (qs.get("per_page") === "500" ? new Promise(() => {}) : { years: [2026], total: 60 }));
      await toPage2();
      fireEvent.change(screen.getByLabelText("Tampilkan"), { target: { value: "50" } });
      await tick(1000);
      expect(lists()).toHaveLength(3);
      expect(lastList().get("per_page")).toBe("50");
      expect(lastList().get("page")).toBe("1");
    });
  });

  it("baris membuka detail tiket; Muat ulang dan Unduh PDF bekerja", async () => {
    mockApi(() => ({ years: [2026] }));
    render(<TicketHistoryPage />);
    expect((await screen.findByText("Gateway")).closest("a")?.getAttribute("href")).toBe("/portal/tickets/1");

    const before = queries().length;
    fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
    await waitFor(() => expect(queries().length).toBe(before + 1));

    fireEvent.click(await screen.findByRole("button", { name: "Unduh PDF" }));
    expect(screen.getByText("dialog PDF")).toBeTruthy();
  });

  it("daftar gagal dimuat: pesan dan Coba lagi memuat ulang daftar serta angka yang gagal", async () => {
    let down = true;
    mockApi(() => (down ? Promise.reject(new Error("Server tidak menjawab")) : { years: [2026] }));
    render(<TicketHistoryPage />);
    expect(await screen.findByText("Server tidak menjawab")).toBeTruthy();
    await waitFor(() => expect(card("Tiket terbuka")).toBe("–"));

    down = false;
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
    expect(await screen.findByText("Gateway")).toBeTruthy();
    await waitFor(() => expect(card("Tiket terbuka")).toBe("1"));
    expect(screen.queryByText("Server tidak menjawab")).toBeNull();
  });
});
