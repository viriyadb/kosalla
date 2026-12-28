import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import type { ComponentType } from "react";

const perms = vi.hoisted(() => ({ canCreate: false, canReview: false, canPublish: false }));
vi.mock("@/hooks/useClientSession", () => ({
  useClientSession: () => ({ loading: false, perms, user: { email: "andi@uji.test" } }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/portal/RichTextEditor", () => ({ default: () => null }));
vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import ManageHomePage from "./page";
import ManageUserArticlesPage from "./user-articles/page";
import NewManageUserArticlePage from "./user-articles/new/page";
import ReviewerQueuePage from "./user-articles/reviewer/page";
import ImplementasiForm from "./tutorial/new/ImplementasiForm";
import TutorialWizard from "./tutorial/new/TutorialWizard";
import { apiFetch } from "@/lib/api";

const TEKNIS = /can_(create|review|publish)|Unauthorized|Viriyastaff|permission|endpoint|\/api\//i;
const layar = () => document.body.textContent ?? "";

beforeEach(() => {
  Object.assign(perms, { canCreate: false, canReview: false, canPublish: false });
  vi.mocked(apiFetch).mockReset().mockResolvedValue({ data: [] });
});
afterEach(() => cleanup());

describe("halaman kelola tanpa teks teknis", () => {
  const tulis = "Anda belum diberi izin menulis artikel. Hubungi admin Kosalla kalau perlu.";
  const cases: Array<[string, ComponentType, string, boolean]> = [
    ["artikel baru", NewManageUserArticlePage, tulis, true],
    ["antrean peninjau", ReviewerQueuePage, "Halaman ini hanya untuk peninjau artikel.", true],
    ["formulir artikel", ImplementasiForm, tulis, false],
    ["wizard artikel", TutorialWizard, tulis, false],
  ];

  it.each(cases)("%s tanpa izin: pesan jelas", async (_name, Page, isi, adaKembali) => {
    render(<Page />);
    expect(await screen.findByRole("heading", { name: "Anda tidak punya akses ke halaman ini" })).toBeTruthy();
    expect(screen.getByText(isi)).toBeTruthy();
    expect(layar()).not.toMatch(TEKNIS);
    if (adaKembali) {
      expect(screen.getByRole("link", { name: "Kembali" }).getAttribute("href")).toBe("/portal/manage/user-articles");
    }
  });

  it("daftar artikel tidak menampilkan izin maupun email akun", async () => {
    render(<ManageUserArticlesPage />);
    expect(await screen.findByText("Belum ada artikel.")).toBeTruthy();
    expect(layar()).not.toMatch(TEKNIS);
    expect(layar()).not.toContain("andi@uji.test");
  });

  it("beranda kelola memakai kalimat biasa", () => {
    render(<ManageHomePage />);
    const judul = screen.getByRole("heading", { level: 1, name: "Kelola" });
    expect(judul.nextElementSibling?.textContent).toBe("Tulis, tinjau, dan terbitkan artikel sesuai izin Anda.");
    expect(screen.getAllByText("Kelola")).toHaveLength(1);
    expect(layar()).not.toContain("Manage");
    expect(screen.getByRole("link", { name: /^Pengetahuan/ }).getAttribute("href")).toBe("/portal/manage/tutorial");
    expect(screen.getByRole("link", { name: /^Artikel pengguna/ }).getAttribute("href")).toBe("/portal/manage/user-articles");
    expect(screen.getAllByText("Tulis, tinjau, dan terbitkan artikel sesuai izin Anda.")).toHaveLength(1);
    expect(layar()).not.toMatch(/Tutorial|User Articles/);
    expect(layar()).not.toMatch(TEKNIS);
  });

  it("formulir dan wizard: daftar produk kosong dijelaskan tanpa alamat API", async () => {
    perms.canCreate = true;
    for (const Page of [ImplementasiForm, TutorialWizard]) {
      render(<Page />);
      expect(await screen.findByText("Daftar produk kosong. Hubungi admin Kosalla.")).toBeTruthy();
      expect(layar()).not.toMatch(TEKNIS);
      cleanup();
    }
  });

  it("antrean peninjau gagal dimuat tanpa pesan server: kalimat biasa", async () => {
    perms.canReview = true;
    vi.mocked(apiFetch).mockRejectedValue({});
    render(<ReviewerQueuePage />);
    expect(await screen.findByText("Gagal memuat antrean tinjauan.")).toBeTruthy();
  });
});
