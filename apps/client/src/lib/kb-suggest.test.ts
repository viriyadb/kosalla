import { describe, it, expect, vi, beforeEach } from "vitest";
import { extractKeywords, fetchKbSuggestions, highlightParts } from "./kb-suggest";
import { apiFetch } from "./api";

vi.mock("./api", () => ({ apiFetch: vi.fn() }));
const api = vi.mocked(apiFetch);

beforeEach(() => api.mockReset());

describe("lib/kb-suggest extractKeywords", () => {
  it("lowercases, drops short words and stopwords, keeps order without duplicates", () => {
    expect(extractKeywords("Koneksi PUTUS tiap 30 menit, koneksi lagi")).toEqual(["koneksi", "putus", "menit", "lagi"]);
  });

  it("returns nothing for stopwords only", () => {
    expect(extractKeywords("yang tidak bisa di")).toEqual([]);
  });
});

describe("lib/kb-suggest fetchKbSuggestions", () => {
  it("does not call the server without keywords", async () => {
    expect(await fetchKbSuggestions("di ke")).toEqual([]);
    expect(api).not.toHaveBeenCalled();
  });

  it("calls /portal/kb/suggest with the encoded subject", async () => {
    const item = { id: 1, title: "Koneksi", slug: "k", product_name: null, excerpt: "", keywords: ["koneksi"] };
    api.mockResolvedValue({ data: [item] });

    expect(await fetchKbSuggestions("koneksi & putus")).toEqual([item]);
    expect(api).toHaveBeenCalledWith("/portal/kb/suggest?q=koneksi%20%26%20putus");
  });

  it("returns an empty list when the request fails", async () => {
    api.mockImplementation(async () => {
      throw new Error("500");
    });
    expect(await fetchKbSuggestions("koneksi")).toEqual([]);
  });
});

describe("lib/kb-suggest highlightParts", () => {
  it("marks keyword hits case-insensitively", () => {
    expect(highlightParts("Koneksi aplikasi terputus", ["koneksi", "putus"])).toEqual([
      { text: "Koneksi", hit: true },
      { text: " aplikasi ter", hit: false },
      { text: "putus", hit: true },
    ]);
  });

  it("returns the whole text unmarked without keywords", () => {
    expect(highlightParts("Judul", [])).toEqual([{ text: "Judul", hit: false }]);
  });
});
