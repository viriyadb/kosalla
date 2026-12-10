import { expect } from "vitest";

/** Tabel tampil sebagai kartu di HP (revisi T4/T6): blok + flex di bawah md, tabel biasa di md ke atas. */
export function expectCardsOnPhone(table: Element | null) {
  expect(table).not.toBeNull();
  const t = table as Element;
  expect(t.className.split(/\s+/)).toEqual(expect.arrayContaining(["block", "md:table"]));
  expect(t.querySelector("thead")?.className.split(/\s+/)).toEqual(expect.arrayContaining(["hidden", "md:table-header-group"]));
  const row = t.querySelector("tbody tr");
  expect(row?.className.split(/\s+/)).toEqual(expect.arrayContaining(["flex", "flex-wrap", "md:table-row"]));
}
