import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import { MAX_ARTICLES, appendArticles, getKbCandidates, getTicketArticle, usesLabel } from "./kb-insert";

const mocked = vi.mocked(apiFetch);

beforeEach(() => {
  mocked.mockReset();
});

describe("lib/kb-insert", () => {
  it("GETs suggestions or a title search", async () => {
    mocked.mockResolvedValue({ data: [{ id: 1 }] });
    expect(await getKbCandidates(7)).toEqual([{ id: 1 }]);
    expect(mocked).toHaveBeenLastCalledWith("/portal/tickets/7/kb-candidates");
    await getKbCandidates(7, "backup harian");
    expect(mocked).toHaveBeenLastCalledWith("/portal/tickets/7/kb-candidates?q=backup%20harian");
  });

  it("GETs an inserted article body", async () => {
    mocked.mockResolvedValue({ data: { id: 3, body_html: "<p>x</p>" } });
    expect((await getTicketArticle(7, 3)).body_html).toBe("<p>x</p>");
    expect(mocked).toHaveBeenCalledWith("/tickets/7/articles/3");
  });

  it("appends kb_article_ids[] and labels usage", () => {
    const fd = new FormData();
    appendArticles(fd, [{ id: 4, title: "A", slug: "a", product_name: null }]);
    expect(fd.getAll("kb_article_ids[]")).toEqual(["4"]);
    expect(usesLabel(0)).toBe("Belum pernah dipakai");
    expect(usesLabel(3)).toBe("Dipakai di 3 tiket");
    expect(MAX_ARTICLES).toBe(3);
  });
});
