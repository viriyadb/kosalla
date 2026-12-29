import { describe, it, expect } from "vitest";
import { passwordChecks, allPasswordChecksPass, edgeSpaceWarning } from "./password-rules";

const byKey = (pw: string, confirm = pw) =>
  Object.fromEntries(passwordChecks(pw, confirm).map((c) => [c.key, c.ok]));

describe("lib/password-rules passwordChecks", () => {
  it("lists the six checks in order with Indonesian labels", () => {
    expect(passwordChecks("Kasir#2026", "Kasir#2026").map((c) => [c.key, c.label])).toEqual([
      ["length", "Minimal 8 karakter"],
      ["upper", "Ada huruf besar"],
      ["lower", "Ada huruf kecil"],
      ["number", "Ada angka"],
      ["symbol", "Ada simbol"],
      ["match", "Kedua password sama"],
    ]);
  });

  it("passes everything for Kasir#2026 typed twice", () => {
    expect(allPasswordChecksPass(passwordChecks("Kasir#2026", "Kasir#2026"))).toBe(true);
  });

  it("flags missing uppercase and symbol for kasir2026", () => {
    const r = byKey("kasir2026");
    expect(r.upper).toBe(false);
    expect(r.symbol).toBe(false);
    expect(allPasswordChecksPass(passwordChecks("kasir2026", "kasir2026"))).toBe(false);
  });

  it("counts a space as a symbol, like the server", () => {
    expect(byKey("Kasir 2026").symbol).toBe(true);
  });

  it("recognises accented letters as upper and lower case", () => {
    const r = byKey("Ásír#2026");
    expect(r.upper).toBe(true);
    expect(r.lower).toBe(true);
  });

  it("counts length in characters, not UTF-16 units", () => {
    expect(byKey("😀😀😀😀Aa1!").length).toBe(true);
    expect(byKey("😀😀😀Aa1").length).toBe(false);
  });

  it("never treats two empty fields as matching", () => {
    expect(byKey("", "").match).toBe(false);
  });

  it("flags different confirmation", () => {
    expect(byKey("Kasir#2026", "Kasir#2025").match).toBe(false);
  });
});

describe("lib/password-rules edgeSpaceWarning", () => {
  it("warns about a space at the start, the end, or both, without changing the password", () => {
    expect(edgeSpaceWarning("Uji12345!")).toBeNull();
    expect(edgeSpaceWarning("Uji 12345!")).toBeNull();
    expect(edgeSpaceWarning(" Uji12345!")).toBe("Password diawali spasi. Spasi ikut menjadi bagian password, pastikan memang disengaja.");
    expect(edgeSpaceWarning("Uji12345! ")).toBe("Password diakhiri spasi. Spasi ikut menjadi bagian password, pastikan memang disengaja.");
    expect(edgeSpaceWarning(" Uji12345!\t")).toBe("Password diawali dan diakhiri spasi. Spasi ikut menjadi bagian password, pastikan memang disengaja.");
    expect(edgeSpaceWarning("")).toBeNull();
  });
});
