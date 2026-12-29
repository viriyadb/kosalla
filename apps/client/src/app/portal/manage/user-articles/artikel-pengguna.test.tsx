import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const nav = vi.hoisted(() => ({ router: { push: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => nav.router, useParams: () => ({ id: "11" }) }));
const perms = vi.hoisted(() => ({ canCreate: true, canReview: true, canPublish: true }));
const akun = vi.hoisted(() => ({ id: 7, email: "a@uji.test" }));
vi.mock("@/hooks/useClientSession", () => ({ useClientSession: () => ({ loading: false, perms, user: akun }) }));
const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("@/lib/api", () => ({ apiFetch }));

import ListPage from "./page";
import NewPage from "./new/page";
import ReviewerPage from "./reviewer/page";
import DetailPage from "./[id]/page";

const INGGRIS = /Create|User Articles|\bArticles?\b|Draft(?!e)|Review|Publish|Back\b|Title|Content|Search|Save|Saving|Submit|Refresh|Status:? all|All Status|Author|Updated|Action\b|View|Approve|Reject|Loading|Queue|Need/i;
const layar = () => document.body.textContent ?? "";
const h1 = () => screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent);
const kirim = () =>
  apiFetch.mock.calls.filter((c) => c[1]?.method && c[1].method !== "GET").map((c) => [c[1].method, c[0], c[1].body ? JSON.parse(c[1].body as string) : null]);

const DRAF = { id: 11, title: "Cara backup", content: "isi", status: "draft", author_email: "a@uji.test", updated_at: "2026-12-20T05:00:00Z" };

beforeEach(() => {
  vi.resetAllMocks();
  Object.assign(perms, { canCreate: true, canReview: true, canPublish: true });
  vi.spyOn(window, "confirm").mockReturnValue(true);
  vi.spyOn(window, "alert").mockImplementation(() => {});
  apiFetch.mockImplementation(async (path: string, init?: RequestInit) => {
    if (init?.method && init.method !== "GET") return { id: 11 };
    return path === "/portal/user-articles/11" ? DRAF : { data: [DRAF, { ...DRAF, id: 12, title: "Lain", status: "published" }] };
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Artikel pengguna", () => {
  it("daftar: satu h1, label status Indonesia, nilai saringan tidak berubah", async () => {
    render(<ListPage />);
    const baris = (await screen.findByText("Cara backup")).closest("tr")!;
    expect(h1()).toEqual(["Artikel pengguna"]);
    expect(within(baris).getByText("Draf")).toBeTruthy();
    expect(screen.getAllByRole("option").map((o) => [(o as HTMLOptionElement).value, o.textContent])).toEqual([
      ["all", "Semua status"], ["draft", "Draf"], ["review", "Menunggu tinjauan"], ["published", "Terbit"],
    ]);
    expect(screen.getByPlaceholderText("Cari judul atau email penulis")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Antrean tinjauan" }).getAttribute("href")).toBe("/portal/manage/user-articles/reviewer");
    expect(within(baris).getByRole("link", { name: "Lihat" }).getAttribute("href")).toBe("/portal/manage/user-articles/11");
    expect(layar()).not.toMatch(INGGRIS);
    fireEvent.click(within(baris).getByRole("button", { name: "Terbitkan" }));
    expect(window.confirm).toHaveBeenCalledWith("Terbitkan artikel ini?");
    await waitFor(() => expect(kirim()).toEqual([["POST", "/portal/user-articles/11/publish", null]]));
  });

  it("daftar tanpa izin menerbitkan: Ajukan tinjauan, tanpa Terbitkan dan Antrean tinjauan", async () => {
    Object.assign(perms, { canReview: false, canPublish: false });
    render(<ListPage />);
    await screen.findByText("Cara backup");
    expect(screen.queryByRole("button", { name: "Terbitkan" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Antrean tinjauan" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ajukan tinjauan" }));
    await waitFor(() => expect(kirim()).toEqual([["POST", "/portal/user-articles/11/submit-review", null]]));
  });

  it("tulis artikel: satu h1, pemeriksaan isian, kiriman tetap sama", async () => {
    render(<NewPage />);
    expect(h1()).toEqual(["Tulis artikel"]);
    expect(layar()).not.toMatch(INGGRIS);
    const simpan = () => fireEvent.click(screen.getByRole("button", { name: "Simpan draf" }));
    simpan();
    expect(window.alert).toHaveBeenLastCalledWith("Judul wajib diisi.");
    fireEvent.change(screen.getByLabelText("Judul"), { target: { value: "A" } });
    simpan();
    expect(window.alert).toHaveBeenLastCalledWith("Isi artikel wajib diisi.");
    fireEvent.change(screen.getByLabelText("Isi"), { target: { value: "B" } });
    simpan();
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith("/portal/manage/user-articles/11"));
    expect(kirim()).toEqual([["POST", "/portal/user-articles", { title: "A", content: "B" }]]);
  });

  it("antrean tinjauan: satu h1, Setujui dan Tolak", async () => {
    render(<ReviewerPage />);
    const baris = (await screen.findByText("Cara backup")).closest("tr")!;
    expect(h1()).toEqual(["Antrean tinjauan"]);
    expect(layar()).not.toMatch(INGGRIS);
    fireEvent.click(within(baris).getByRole("button", { name: "Setujui" }));
    expect(window.confirm).toHaveBeenLastCalledWith("Setujui artikel ini?");
    await waitFor(() => expect(kirim()).toEqual([["POST", "/portal/user-articles/11/approve", null]]));
    fireEvent.click(within((await screen.findByText("Cara backup")).closest("tr")!).getByRole("button", { name: "Tolak" }));
    expect(window.confirm).toHaveBeenLastCalledWith("Tolak artikel ini?");
    await waitFor(() => expect(kirim()[1]).toEqual(["POST", "/portal/user-articles/11/reject", null]));
  });

  it("detail: satu h1, status Indonesia, Simpan mengirim PUT yang sama", async () => {
    render(<DetailPage />);
    await screen.findByLabelText("Judul");
    expect(h1()).toEqual(["Detail artikel"]);
    expect(screen.getByText("Status: Draf")).toBeTruthy();
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Kembali", "Simpan", "Terbitkan"]);
    expect(layar()).not.toMatch(INGGRIS);
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(kirim()).toEqual([["PUT", "/portal/user-articles/11", { title: "Cara backup", content: "isi" }]]));
  });
});
