import { describe, it, expect } from "vitest";
import { visibleComments, countInternal, conversationSubtitle, oldestFirst } from "./comment-tabs";

const pub = { id: 1, is_internal: false };
const note = { id: 2, is_internal: true };

describe("lib/comment-tabs visibleComments", () => {
  it("shows staff only public replies on the customer tab", () => {
    expect(visibleComments([pub, note], "public", true)).toEqual([pub]);
  });

  it("shows staff only internal notes on the internal tab", () => {
    expect(visibleComments([pub, note], "internal", true)).toEqual([note]);
  });

  it("never shows internal notes to customers, whatever the tab", () => {
    expect(visibleComments([pub, note], "internal", false)).toEqual([pub]);
    expect(visibleComments([pub, note], "public", false)).toEqual([pub]);
  });
});

describe("lib/comment-tabs countInternal", () => {
  it("counts internal notes", () => {
    expect(countInternal([pub, note, { id: 3, is_internal: true }])).toBe(2);
    expect(countInternal([])).toBe(0);
  });
});

describe("conversationSubtitle (revisi T8)", () => {
  const pub = { is_internal: false };
  const int = { is_internal: true };

  it("counts public replies, plus notes for staff", () => {
    expect(conversationSubtitle([pub, pub, int], true)).toBe("2 balasan · 1 catatan");
    expect(conversationSubtitle([int], true)).toBe("0 balasan · 1 catatan");
  });

  it("never mentions notes for customers and is empty without messages", () => {
    expect(conversationSubtitle([pub, int], false)).toBe("1 balasan");
    expect(conversationSubtitle([], true)).toBeUndefined();
    expect(conversationSubtitle([pub, pub], true)).toBe("2 balasan");
  });
});

describe("oldestFirst", () => {
  const at = (id: number, created_at: string) => ({ id, created_at });

  it("mengurutkan lama ke baru, seri dipecah dengan id, tanpa mengubah array asal", () => {
    const api = [at(4, "2026-12-18T05:00:00Z"), at(3, "2026-12-18T02:00:00Z"), at(2, "2026-12-18T02:00:00Z"), at(1, "2026-12-18T03:00:00Z")];
    expect(oldestFirst(api).map((c) => c.id)).toEqual([2, 3, 1, 4]);
    expect(api.map((c) => c.id)).toEqual([4, 3, 2, 1]);
  });
});
