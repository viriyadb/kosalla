import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";

vi.mock("@/lib/ai-topics", async (orig) => ({
  ...(await orig<typeof import("@/lib/ai-topics")>()),
  listAiTopics: vi.fn(),
}));

import { listAiTopics } from "@/lib/ai-topics";
import TopTopicsCard from "./TopTopicsCard";

const list = vi.mocked(listAiTopics);

beforeEach(() => {
  list.mockReset();
});
afterEach(() => cleanup());

describe("TopTopicsCard", () => {
  it("TopTopicsCard renders three and hides on 403", async () => {
    list.mockResolvedValue({
      recap_date: "2026-12-16",
      topics: [1, 2, 3].map((i) => ({ id: i, label: `Topik ${i}`, product: null, approx_count: 10 - i, user_article_id: null, can_create_article: false })),
    });
    render(<TopTopicsCard href="/portal/ai-topics" />);

    expect(await screen.findByText("3 topik teratas minggu ini")).toBeTruthy();
    expect(screen.getByText("Topik 1")).toBeTruthy();
    expect(screen.getByText("sekitar 9")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Lihat semua" }).getAttribute("href")).toBe("/portal/ai-topics");
    expect(list).toHaveBeenCalledWith(3);

    cleanup();
    list.mockRejectedValue(Object.assign(new Error("403"), { status: 403 }));
    const { container } = render(<TopTopicsCard href="/admin/ai-topics" />);
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    expect(container.textContent).toBe("");
  });

  it("hides when there are no topics", async () => {
    list.mockResolvedValue({ recap_date: null, topics: [] });
    const { container } = render(<TopTopicsCard href="/admin/ai-topics" />);

    await waitFor(() => expect(list).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });
});
