import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";

vi.mock("@/lib/ai-topics", async (orig) => ({
  ...(await orig<typeof import("@/lib/ai-topics")>()),
  listAiTopics: vi.fn(),
  createTopicArticle: vi.fn(),
}));

import { createTopicArticle, listAiTopics, type TopicRow } from "@/lib/ai-topics";
import AiTopicsPanel from "./AiTopicsPanel";

const list = vi.mocked(listAiTopics);
const create = vi.mocked(createTopicArticle);

const topics: TopicRow[] = [
  { id: 1, label: "Tablespace penuh", product: { id: 3, name: "Oracle Database" }, approx_count: 8, user_article_id: null, can_create_article: true },
  { id: 2, label: "Login gagal", product: { id: 3, name: "Oracle Database" }, approx_count: 3, user_article_id: 44, can_create_article: false },
  { id: 3, label: "Printer error", product: null, approx_count: 2, user_article_id: null, can_create_article: false },
];

beforeEach(() => {
  list.mockReset().mockResolvedValue({ recap_date: "2026-12-16", topics });
  create.mockReset().mockResolvedValue({ user_article_id: 50, edit_url: "/portal/manage/user-articles/50" });
});
afterEach(() => cleanup());

const rowOf = async (label: string) => (await screen.findByText(label)).closest("tr")!;

describe("AiTopicsPanel", () => {
  it("satu judul h1 baku", async () => {
    render(<AiTopicsPanel />);
    await screen.findByText("Login gagal");
    const h1 = screen.getAllByRole("heading", { level: 1 });
    expect(h1.map((h) => h.textContent)).toEqual(["Topik masalah"]);
    expect(h1[0].className).toContain("sm:text-[40px]");
  });

  it("panel shows sekitar N, existing article link and create button", async () => {
    render(<AiTopicsPanel />);

    const first = await rowOf("Tablespace penuh");
    expect(within(first).getByText("sekitar 8")).toBeTruthy();
    expect(within(first).getByRole("button", { name: "✦ Buat artikel KB" })).toBeTruthy();

    const second = await rowOf("Login gagal");
    const link = within(second).getByRole("link", { name: "Artikel sudah ada" });
    expect(link.getAttribute("href")).toBe("/portal/manage/user-articles/44");

    const third = await rowOf("Printer error");
    expect(within(third).queryByRole("button")).toBeNull();
    expect(screen.getByText(/Rekap/)).toBeTruthy();
  });

  it("create article shows draft link", async () => {
    render(<AiTopicsPanel />);

    fireEvent.click(within(await rowOf("Tablespace penuh")).getByRole("button", { name: "✦ Buat artikel KB" }));

    const link = await screen.findByRole("link", { name: "Buka draf artikel" });
    expect(link.getAttribute("href")).toBe("/portal/manage/user-articles/50");
    expect(screen.getByText("Draf masuk alur tinjau seperti biasa; tidak terbit sendiri.")).toBeTruthy();
    expect(create).toHaveBeenCalledWith(1);
  });

  it("409 shows Artikel sudah ada", async () => {
    create.mockRejectedValue(Object.assign(new Error("Artikel sudah ada."), { status: 409 }));
    render(<AiTopicsPanel />);

    fireEvent.click(within(await rowOf("Tablespace penuh")).getByRole("button", { name: "✦ Buat artikel KB" }));

    expect(await within(await rowOf("Tablespace penuh")).findByText("Artikel sudah ada.")).toBeTruthy();
  });

  it("admin variant shows draft number without a dead portal link", async () => {
    render(<AiTopicsPanel linkArticles={false} />);

    const second = await rowOf("Login gagal");
    expect(within(second).queryByRole("link")).toBeNull();
    expect(within(second).getByText("Artikel sudah ada (draf #44)")).toBeTruthy();

    fireEvent.click(within(await rowOf("Tablespace penuh")).getByRole("button", { name: "✦ Buat artikel KB" }));
    expect(await screen.findByText("Draf #50 dibuat. Buka lewat portal staf → Pengetahuan; draf masuk alur tinjau seperti biasa.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Buka draf artikel" })).toBeNull();
  });

  it("empty state text", async () => {
    list.mockResolvedValue({ recap_date: null, topics: [] });
    render(<AiTopicsPanel />);

    expect(await screen.findByText("Belum ada rekap topik. Rekap berjalan setiap hari pukul 06.00.")).toBeTruthy();
  });
});
