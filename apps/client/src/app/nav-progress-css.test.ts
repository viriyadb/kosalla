import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";

const css = readFileSync(resolve(__dirname, "globals.css"), "utf8").replace(/\r\n/g, "\n");

it("garis tanda memuat punya animasi, dan diam saat pengguna meminta gerak dikurangi", () => {
  expect(css).toMatch(/\.k-nav\[data-memuat-halaman\] \{[^}]*animation: k-nav /);
  expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\n\s*\.k-nav, \.k-nav\[data-memuat-halaman\] \{ animation: none; transition: none; \}/);
});
