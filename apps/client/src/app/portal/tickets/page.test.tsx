import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

const session = vi.hoisted(() => ({ value: { loading: false, user: { master_role_id: 3 } as { master_role_id: number } | null } }));
vi.mock("@/hooks/useClientSession", () => ({ useClientSession: () => session.value }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/portal/tickets/CustomerTicketList", () => ({ default: () => <p>daftar customer</p> }));
vi.mock("@/components/portal/ReportPdfDialog", () => ({ ReportPdfDialog: () => null }));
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

  it("staf tetap melihat daftar tiket lama", async () => {
    session.value = { loading: false, user: { master_role_id: 2 } };
    render(<TicketHistoryPage />);
    expect(screen.queryByText("daftar customer")).toBeNull();
    expect(await screen.findByPlaceholderText("Cari nomor atau judul tiket")).toBeTruthy();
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
    expect(tabCount(/^Semua/)).toBe("Semua250");
    expect(tabCount(/^Terbuka/)).toBe("Terbuka180");
    expect(tabCount(/^Ditutup/)).toBe("Ditutup70");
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

    fireEvent.change(yearSelect(), { target: { value: "" } });
    await waitFor(() => expect(card("Tiket terbuka")).toBe("1"));
    expect(tabCount(/^Semua/)).toBe("Semua1");
  });

  it("semua teks berbahasa Indonesia; nilai status ke API tidak berubah", async () => {
    const statuses = ["open", "closed", "close", "in_progress", "resolved", "pending"];
    mockApi(() => ({
      years: [2026],
      data: statuses.map((status, i) => ({ ...ticket, id: i + 1, ticket_number: `TCK-${i + 1}`, status })),
    }));
    render(<TicketHistoryPage />);
    const badge = (n: number) => screen.getByText(`TCK-${n}`).closest("tr")!.children[2].textContent;
    await screen.findByText("TCK-1");
    expect(statuses.map((_, i) => badge(i + 1))).toEqual([
      "• Terbuka", "• Ditutup", "• Ditutup", "• Sedang dikerjakan", "• Selesai", "• Menunggu",
    ]);
    expect(screen.getAllByRole("columnheader").map((th) => th.textContent).filter(Boolean)).toEqual([
      "Nomor tiket", "Judul", "Status", "Prioritas", "Produk", "Dibuat",
    ]);
    expect(screen.getByText("Tiket terbuka")).toBeTruthy();
    expect(screen.getByText("Tiket ditutup")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Muat ulang" })).toBeTruthy();
    for (const old of ["Open Tickets", "Avg. Response", "All Organizations", "Closed", "Show"]) {
      expect(screen.queryByText(old)).toBeNull();
    }

    fireEvent.click(screen.getByRole("button", { name: /^Terbuka/ }));
    await waitFor(() => expect(lastList().get("status")).toBe("open"));
    fireEvent.click(screen.getByRole("button", { name: /^Ditutup/ }));
    await waitFor(() => expect(lastList().get("status")).toBe("closed"));
    fireEvent.click(screen.getByRole("button", { name: /^Semua/ }));
    await waitFor(() => expect(lastList().has("status")).toBe(false));
  });
});
