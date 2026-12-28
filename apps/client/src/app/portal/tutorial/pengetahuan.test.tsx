import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

const nav = vi.hoisted(() => ({ router: { push: vi.fn() }, sp: new URLSearchParams() }));
vi.mock("next/navigation", () => ({
  useRouter: () => nav.router,
  useSearchParams: () => nav.sp,
  useParams: () => ({ slug: "cara-backup" }),
}));
const perms = vi.hoisted(() => ({ canCreate: true, canReview: true, canPublish: true }));
vi.mock("@/hooks/useClientSession", () => ({ useClientSession: () => ({ loading: false, perms }) }));
const api = vi.hoisted(() => ({ calls: [] as string[], rows: [] as Record<string, unknown>[] }));
vi.mock("@/lib/api", () => ({
  API_BASE: "/api",
  downloadWithAuth: vi.fn(),
  apiFetch: (path: string) => {
    api.calls.push(path);
    if (path.startsWith("/portal/kb/articles/")) return Promise.resolve({ data: { title: "Cara backup", slug: "cara-backup", content_html: "<p>isi</p>" } });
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
  Object.assign(perms, { canCreate: true, canReview: true, canPublish: true });
});
afterEach(() => cleanup());

describe("Pengetahuan customer", () => {
  it("daftar: judul, keterangan, dan isian berbahasa Indonesia", async () => {
    render(<TutorialListPage />);
    expect(await screen.findByText("Tidak ada artikel.")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Pengetahuan" })).toBeTruthy();
    expect(screen.getByText("Panduan dan jawaban untuk produk yang Anda pakai.")).toBeTruthy();
    expect(screen.getByPlaceholderText("Cari panduan")).toBeTruthy();
    expect(screen.getByRole("option", { name: "Semua produk" })).toBeTruthy();
    expect(layar()).not.toMatch(INGGRIS);
  });

  it("artikel: Unduh PDF dan Kembali ke Pengetahuan", async () => {
    render(<TutorialDetailPage />);
    expect(await screen.findByRole("button", { name: "Unduh PDF" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Kembali ke Pengetahuan" })).toBeTruthy();
    expect(layar()).not.toMatch(INGGRIS);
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
    expect(screen.getByRole("button", { name: "Tulis artikel" })).toBeTruthy();
    expect(layar()).not.toMatch(INGGRIS);
  });

  it("tanpa izin menulis: pesan kosong tidak menunjuk tombol yang tidak ada", async () => {
    perms.canCreate = false;
    render(<ManageTutorialPage />);
    expect(await screen.findByText("Belum ada artikel.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tulis artikel" })).toBeNull();
  });

  it.each([
    ["Draf", "draft"],
    ["Menunggu tinjauan", "review"],
    ["Terbit", "published"],
    ["Ditolak", "rejected"],
  ])("tab %s mengirim status %s", async (label, status) => {
    render(<ManageTutorialPage />);
    expect(await screen.findByRole("button", { name: "Semua" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: label }));
    await waitFor(() => expect(api.calls.some((c) => c.includes(`status=${status}`))).toBe(true));
  });

  it("lencana status memakai label yang sama dengan tab", async () => {
    api.rows = [
      { id: 1, title: "A", status: "draft", product_id: 1 },
      { id: 2, title: "B", status: "review", product_id: 1 },
      { id: 3, title: "C", status: "published", product_id: 1, published_by_email: "p@uji.test" },
      { id: 4, title: "D", status: "rejected", product_id: 1 },
      { id: 5, title: "E", status: "review", reviewed_at: "2026-12-20T01:00:00Z", product_id: 1, created_by_email: "a@uji.test" },
    ];
    render(<ManageTutorialPage />);
    await screen.findByText("5 artikel");
    const badges = Array.from(document.querySelectorAll("tbody tr td:nth-child(3)")).map((td) => td.textContent);
    expect(badges).toEqual(["Draf", "Menunggu tinjauan", "Terbit", "Ditolak", "Disetujui"]);
    expect(document.querySelector("tbody td:nth-child(3) span")?.className).not.toMatch(/capitalize/);
    expect(layar()).not.toMatch(INGGRIS);
  });
});
