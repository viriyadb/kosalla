import { describe, it, expect } from "vitest";
import { visibleComments, countInternal } from "./comment-tabs";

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
