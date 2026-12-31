import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

const nav = vi.hoisted(() => ({ router: { push: vi.fn() }, sp: new URLSearchParams() }));
vi.mock("next/navigation", () => ({
  useRouter: () => nav.router,
  useSearchParams: () => nav.sp,
  useParams: () => ({ slug: "cara-backup" }),
}));
const perms = vi.hoisted(() => ({ canCreate: true, canReview: true, canPublish: true }));
const akun = vi.hoisted(() => ({ id: 7, master_role_id: 2 }));
vi.mock("@/hooks/useClientSession", () => ({ useClientSession: () => ({ loading: false, perms, user: akun }) }));
const api = vi.hoisted(() => ({ calls: [] as string[], rows: [] as Record<string, unknown>[], articleError: "", listError: "", staffError: "" }));
const sala = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/assistant", () => ({ getAiCapabilities: () => Promise.resolve({ assistant: sala.on }) }));
const unduh = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({
  API_BASE: "/api",
  downloadWithAuth: unduh,
  apiFetch: (path: string) => {
    api.calls.push(path);
    if (path.startsWith("/portal/kb/articles/")) {
      if (api.articleError) return Promise.reject(new Error(api.articleError));
      return Promise.resolve({
        data: {
          title: "Cara backup",
          slug: "cara-backup",
          product_name: "Oracle DB",
          updated_at: "2026-12-20T05:00:00Z",
          content_html: "<h1>Langkah</h1><p>isi</p><table><tbody><tr><td>sel</td></tr></tbody></table>",
        },
      });
    }
    if (path.startsWith("/portal/kb/articles?") && api.listError) return Promise.reject(new Error(api.listError));
    if (path.startsWith("/portal/user-articles") && api.staffError) return Promise.reject(new Error(api.staffError));
    if (path === "/portal/master-products") return Promise.resolve({ data: [{ id: 1, name: "Oracle DB" }] });
    return Promise.resolve({ data: api.rows, last_page: 1, total: api.rows.length });
  },
}));

import TutorialListPage from "./page";
import TutorialDetailPage from "./[slug]/page";
import ManageTutorialPage from "../manage/tutorial/page";

const layar = () => document.body.textContent ?? "";
const INGGRIS = /All Products|Knowledge Base|Search|Export|Refresh|Create Article|Articles|Drafts|Review|Ready to Publish|Published|Rejected|Loading|Show|Updated|Submitted|Title|Product\b|Action|Open\b/;

beforeEach(() => {
  api.calls = [];
  api.rows = [];
  api.articleError = "";
  api.listError = "";
  api.staffError = "";
  sala.on = false;
  nav.sp = new URLSearchParams();
  nav.router.push.mockClear();
  unduh.mockReset().mockResolvedValue(undefined);
  Object.assign(perms, { canCreate: true, canReview: true, canPublish: true });
});
afterEach(() => cleanup());

const ARTIKEL = [
  { id: 1, title: "Cara backup", slug: "cara-backup", product_id: 1, product_name: "Oracle DB", updated_at: "2026-12-20T05:00:00Z" },
  { id: 2, title: "Akun terkunci", slug: "akun-terkunci", product_id: 2, product_name: "Tibero", updated_at: "2026-11-28T05:00:00Z" },
];

describe("Pengetahuan customer", () => {
  it("judul, keterangan, dan isian berbahasa Indonesia; kosong dijelaskan", async () => {
    render(<TutorialListPage />);
    expect(await screen.findByText("Belum ada artikel untuk produk Anda.")).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual(["Pengetahuan"]);
    expect(screen.getByText("Panduan dan jawaban untuk produk yang Anda pakai.")).toBeTruthy();
    expect(screen.getByPlaceholderText("Cari panduan")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Hapus pencarian" })).toBeNull();
    expect(layar()).not.toMatch(INGGRIS);
  });

  it("daftar dimuat sekali begitu halaman dibuka; jeda hanya untuk mengetik", async () => {
    vi.useFakeTimers();
    try {
      const muat = () => api.calls.filter((c) => c.startsWith("/portal/kb/articles?")).length;
      render(<TutorialListPage />);
      await act(() => vi.advanceTimersByTimeAsync(5));
      expect(muat()).toBe(1);
      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(muat()).toBe(1);

      fireEvent.change(screen.getByPlaceholderText("Cari panduan"), { target: { value: "rman" } });
      await act(() => vi.advanceTimersByTimeAsync(200));
      expect(muat()).toBe(1);
      await act(() => vi.advanceTimersByTimeAsync(200));
      expect(muat()).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("daftar bergaris: judul bertautan, produk dan tanggal, tombol Baca", async () => {
    api.rows = ARTIKEL;
    render(<TutorialListPage />);
    const judul = await screen.findByRole("link", { name: "Cara backup" });
    const tujuan = "/portal/tutorial/cara-backup?back=%2Fportal%2Ftutorial";
    expect(judul.getAttribute("href")).toBe(tujuan);
    const baca = screen.getByRole("link", { name: "Baca Cara backup" });
    expect(baca.textContent).toBe("Baca");
    expect(baca.getAttribute("href")).toBe(tujuan);
    expect(baca.className).toContain("min-h-11");
    const baris = judul.closest("li")!;
    expect(baris.className).toContain("border-b");
    expect(baris.closest(".bg-white.rounded-2xl")).toBeTruthy();
    expect(baris.textContent).toContain("Oracle DB · diperbarui 20 Des 2026");
  });

  it("tautan artikel tetap membawa halaman asal (return)", async () => {
    api.rows = ARTIKEL;
    nav.sp = new URLSearchParams("return=/portal/tickets/7");
    render(<TutorialListPage />);
    const href = (await screen.findByRole("link", { name: "Cara backup" })).getAttribute("href")!;
    const q = new URL(href, "http://x").searchParams;
    expect(q.get("return")).toBe("/portal/tickets/7");
    expect(q.get("back")).toBe("/portal/tutorial?return=%2Fportal%2Ftickets%2F7");
  });

  it("saringan produk: tombol bulat dengan aria-pressed, mengirim product_id, pilihan tidak hilang", async () => {
    api.rows = ARTIKEL;
    render(<TutorialListPage />);
    const tibero = await screen.findByRole("button", { name: "Tibero" });
    const semua = screen.getByRole("button", { name: "Semua produk" });
    expect([semua, tibero].map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false"]);
    expect(semua.className).toContain("bg-[var(--k-petrol)]");
    expect(tibero.className).toContain("rounded-full");
    expect(tibero.className).toContain("min-h-11");

    api.rows = [ARTIKEL[1]];
    fireEvent.click(tibero);
    await waitFor(() => expect(api.calls.some((c) => c.includes("product_id=2"))).toBe(true));
    await waitFor(() => expect(screen.queryByRole("link", { name: "Cara backup" })).toBeNull());
    expect(screen.getByRole("button", { name: "Tibero" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Oracle DB" })).toBeTruthy();
  });

  it("hasil cari kosong menyebut kata yang dicari dan bisa dihapus", async () => {
    render(<TutorialListPage />);
    await screen.findByText("Belum ada artikel untuk produk Anda.");
    fireEvent.change(screen.getByPlaceholderText("Cari panduan"), { target: { value: "rman" } });
    expect(await screen.findByText('Tidak ada artikel yang cocok dengan "rman".')).toBeTruthy();
    expect(api.calls.some((c) => c.includes("q=rman"))).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Hapus pencarian" }));
    expect(await screen.findByText("Belum ada artikel untuk produk Anda.")).toBeTruthy();
    expect((screen.getByPlaceholderText("Cari panduan") as HTMLInputElement).value).toBe("");
  });

  it("gagal dimuat: pesan dan Coba lagi, bukan 'belum ada artikel'", async () => {
    api.listError = "Server sedang bermasalah.";
    render(<TutorialListPage />);
    expect((await screen.findByRole("alert")).textContent).toContain("Server sedang bermasalah.");
    expect(screen.queryByText("Belum ada artikel untuk produk Anda.")).toBeNull();
    api.listError = "";
    api.rows = ARTIKEL;
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
    expect(await screen.findByRole("link", { name: "Cara backup" })).toBeTruthy();
  });

  it("kotak bantuan: Buat tiket selalu ada, Tanya Sala hanya bila asisten menyala", async () => {
    render(<TutorialListPage />);
    expect(await screen.findByText("Belum menemukan jawabannya?")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Buat tiket" }).getAttribute("href")).toBe("/portal/tickets/new");
    await screen.findByText("Belum ada artikel untuk produk Anda.");
    expect(screen.queryByRole("button", { name: "Tanya Sala" })).toBeNull();
    expect(layar()).not.toContain("Sala");
    cleanup();

    sala.on = true;
    const buka = vi.fn();
    window.addEventListener("kosalla:open-sala", buka);
    render(<TutorialListPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Tanya Sala" }));
    window.removeEventListener("kosalla:open-sala", buka);
    expect(buka).toHaveBeenCalledTimes(1);
  });
});

describe("Halaman artikel customer", () => {
  it("satu h1, remah roti, kolom baca, dan ajakan di akhir", async () => {
    render(<TutorialDetailPage />);
    expect(await screen.findByRole("heading", { level: 1, name: "Cara backup" })).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const remah = screen.getByRole("navigation", { name: "Remah roti" });
    expect(remah.textContent).toBe("Pengetahuan / Cara backup");
    expect(screen.getByRole("link", { name: "Pengetahuan" }).getAttribute("href")).toBe("/portal/tutorial");
    expect(screen.getByText("Oracle DB · diperbarui 20 Des 2026")).toBeTruthy();
    expect(document.querySelector("article")?.className).toContain("max-w-[760px]");
    expect(screen.getByRole("table").parentElement?.className).toContain("overflow-x-auto");
    expect(screen.getByText("Masih terkendala?")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Buat tiket" }).getAttribute("href")).toBe("/portal/tickets/new");
    expect(screen.queryByRole("button", { name: "Kembali" })).toBeNull();
    expect(layar()).not.toMatch(INGGRIS);
  });

  it("Unduh PDF memakai alamat yang sama, org_id diteruskan", async () => {
    nav.sp = new URLSearchParams("org_id=12");
    render(<TutorialDetailPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Unduh PDF" }));
    await waitFor(() => expect(unduh).toHaveBeenCalledWith("/api/portal/kb/articles/cara-backup/export-pdf?org_id=12", "knowledge-base-cara-backup.pdf"));
    expect(api.calls).toContain("/portal/kb/articles/cara-backup?org_id=12");
  });

  it("remah roti kembali ke daftar dengan saringannya; asal lain mendapat tombol Kembali", async () => {
    nav.sp = new URLSearchParams({ back: "/portal/tutorial?return=x" });
    render(<TutorialDetailPage />);
    await screen.findByRole("heading", { level: 1, name: "Cara backup" });
    expect(screen.getByRole("link", { name: "Pengetahuan" }).getAttribute("href")).toBe("/portal/tutorial?return=x");
    cleanup();

    nav.sp = new URLSearchParams({ back: "/portal/tickets/7" });
    render(<TutorialDetailPage />);
    await screen.findByRole("heading", { level: 1, name: "Cara backup" });
    fireEvent.click(screen.getByRole("button", { name: "Kembali" }));
    expect(nav.router.push).toHaveBeenCalledWith("/portal/tickets/7");
  });

  it("gagal dimuat: pesan server tampil, tetap satu h1, tanpa Unduh PDF", async () => {
    api.articleError = "Artikel tidak ditemukan.";
    render(<TutorialDetailPage />);
    expect((await screen.findByRole("alert")).textContent).toBe("Artikel tidak ditemukan.");
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual(["Artikel tidak bisa dibuka"]);
    expect(screen.queryByRole("button", { name: "Unduh PDF" })).toBeNull();
  });
});

describe("Pengetahuan staf", () => {
  it("judul, isian, dan tombol berbahasa Indonesia", async () => {
    render(<ManageTutorialPage />);
    expect(await screen.findByText("Belum ada artikel. Tulis artikel pertama lewat tombol di atas.")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Pengetahuan" })).toBeTruthy();
    expect(screen.getByText("Artikel yang dibaca customer dan dipakai Sala saat menjawab.")).toBeTruthy();
    expect(screen.getByPlaceholderText("Cari judul artikel")).toBeTruthy();
    expect(screen.getByRole("option", { name: "Semua produk" })).toBeTruthy();
    expect(screen.getByText("0 artikel")).toBeTruthy();
    expect(screen.getByText("Tampilkan")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Tulis artikel" })).toBeTruthy();
    expect(layar()).not.toMatch(INGGRIS);
  });

  it("tanpa izin menulis: pesan kosong tidak menunjuk tombol yang tidak ada", async () => {
    perms.canCreate = false;
    render(<ManageTutorialPage />);
    expect(await screen.findByText("Belum ada artikel.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Tulis artikel" })).toBeNull();
  });

  it.each([
    ["Draf", "draft"],
    ["Menunggu tinjauan", "review"],
    ["Terbit", "published"],
    ["Perlu perbaikan", "rejected"],
  ])("tab %s mengirim status %s", async (label, status) => {
    render(<ManageTutorialPage />);
    const semua = await screen.findByRole("button", { name: "Semua" });
    expect(semua.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: label }));
    await waitFor(() => expect(api.calls.some((c) => c.includes(`status=${status}`))).toBe(true));
    expect(screen.getByRole("button", { name: label }).getAttribute("aria-pressed")).toBe("true");
  });

  const baris = (judul: string) => screen.getByRole("link", { name: judul }).closest("li")!;

  it("daftar bergaris: lencana selalu berteks, penulis, tanggal, dan alasan perbaikan", async () => {
    api.rows = [
      { id: 1, title: "A", status: "draft", product_id: 1, product_name: "Oracle DB", created_by_email: "a@uji.test", updated_at: "2026-12-26T05:00:00Z" },
      { id: 2, title: "B", status: "review", product_id: 1 },
      { id: 3, title: "C", status: "published", product_id: 1, published_by_email: "p@uji.test", published_at: "2026-12-20T05:00:00Z", updated_at: "2026-12-27T05:00:00Z" },
      { id: 4, title: "D", status: "rejected", rejected_reason: "langkah 3 belum lengkap", product_id: 1 },
      { id: 5, title: "E", status: "review", reviewed_at: "2026-12-20T01:00:00Z", product_id: 1 },
    ];
    render(<ManageTutorialPage />);
    await screen.findByText("1–5 dari 5 artikel");
    const lencana = ["A", "B", "C", "D", "E"].map((j) => baris(j).querySelector("[data-status]")?.textContent);
    expect(lencana).toEqual(["Draf", "Menunggu tinjauan", "Terbit", "Perlu perbaikan", "Disetujui"]);
    expect(baris("A").className).toContain("border-b");
    expect(baris("A").textContent).toContain("Oracle DB · ditulis a@uji.test");
    expect(baris("A").textContent).toContain("Diperbarui 26 Des 2026");
    expect(baris("C").textContent).toContain("Diterbitkan 20 Des 2026");
    expect(baris("C").textContent).toContain("oleh p@uji.test");
    expect(baris("D").textContent).toContain("Alasan: langkah 3 belum lengkap");
    expect(document.querySelector("table")).toBeNull();
    expect(layar()).not.toMatch(INGGRIS);
  });

  // Tombol baris mengikuti izin yang dipakai halaman detail (created_by 7 = akun ini).
  it.each([
    ["penulis, draf miliknya", { canCreate: true }, { status: "draft", created_by: 7 }, "Lanjutkan"],
    ["penulis, draf orang lain", { canCreate: true }, { status: "draft", created_by: 8 }, "Buka"],
    ["penulis, dikembalikan", { canCreate: true }, { status: "rejected", created_by: 7 }, "Perbaiki"],
    ["penulis, menunggu tinjauan", { canCreate: true }, { status: "review", created_by: 7 }, "Ubah"],
    ["penulis, sudah terbit", { canCreate: true }, { status: "published", published_at: "2026-12-20", created_by: 7 }, "Buka"],
    ["peninjau, menunggu tinjauan", { canReview: true }, { status: "review", created_by: 8 }, "Tinjau"],
    ["peninjau, tulisannya sendiri", { canReview: true }, { status: "review", created_by: 7 }, "Buka"],
    ["peninjau, dipegang peninjau lain", { canReview: true }, { status: "review", created_by: 8, reviewer_id: 9 }, "Buka"],
    ["peninjau, sudah disetujui", { canReview: true }, { status: "review", reviewed_at: "2026-12-20", created_by: 8 }, "Buka"],
    ["penerbit, sudah terbit", { canPublish: true }, { status: "published", published_at: "2026-12-20", created_by: 8 }, "Ubah"],
    ["penerbit, draf orang lain", { canPublish: true }, { status: "draft", created_by: 8 }, "Lanjutkan"],
  ])("tombol baris: %s", async (_nama, izin, artikel, tombol) => {
    Object.assign(perms, { canCreate: false, canReview: false, canPublish: false }, izin);
    api.rows = [{ id: 11, title: "Artikel uji", product_id: 1, ...artikel }];
    render(<ManageTutorialPage />);
    const link = await screen.findByRole("link", { name: `${tombol} Artikel uji` });
    expect(link.textContent).toBe(tombol);
    expect(link.getAttribute("href")).toBe("/portal/manage/tutorial/11?return=%2Fportal%2Fmanage%2Ftutorial");
    expect(link.className).toContain("min-h-11");
  });

  it("tampilan daftar mengikuti izin; antrean tinjauan memakai alamatnya sendiri", async () => {
    render(<ManageTutorialPage />);
    for (const nama of ["Artikel saya", "Draf Viriya", "Artikel organisasi", "Antrean tinjauan", "Tinjauan saya", "Siap terbit"]) {
      expect(await screen.findByRole("button", { name: nama })).toBeTruthy();
    }
    fireEvent.click(screen.getByRole("button", { name: "Antrean tinjauan" }));
    await waitFor(() => expect(api.calls.some((c) => c.startsWith("/portal/user-articles/review/queue?"))).toBe(true));
    expect(screen.queryByRole("button", { name: "Semua" })).toBeNull();
    cleanup();

    Object.assign(perms, { canReview: false, canPublish: false });
    render(<ManageTutorialPage />);
    expect(await screen.findByRole("button", { name: "Artikel saya" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Antrean tinjauan" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Artikel organisasi" })).toBeNull();
  });

  it("gagal dimuat: pesan tampil, bukan 'belum ada artikel'; Muat ulang memuat lagi", async () => {
    api.staffError = "Server sedang bermasalah.";
    render(<ManageTutorialPage />);
    expect((await screen.findByRole("alert")).textContent).toContain("Server sedang bermasalah.");
    expect(layar()).not.toContain("Belum ada artikel");
    api.staffError = "";
    api.rows = [{ id: 1, title: "A", status: "draft", product_id: 1 }];
    fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
    expect(await screen.findByRole("link", { name: "A" })).toBeTruthy();
  });
});
