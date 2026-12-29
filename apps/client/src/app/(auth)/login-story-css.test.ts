import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect } from "vitest";

const css = readFileSync(resolve(__dirname, "../globals.css"), "utf8").replace(/\r\n/g, "\n");
const story = css.slice(css.indexOf("Halaman masuk: cerita tiket"));

describe("globals.css, animasi halaman masuk", () => {
  it("mematikan semua animasi cerita saat pengguna meminta gerak dikurangi", () => {
    expect(css).toContain("Halaman masuk: cerita tiket");

    const block = /@media \(prefers-reduced-motion: reduce\) \{\n\s*([^{}]*)\{\s*animation: none;\s*\}/.exec(story);
    expect(block).not.toBeNull();
    const stopped = block![1].split(",").map((s) => s.trim());

    // Setiap kelas yang dianimasikan harus ikut disebut, termasuk yang ditambahkan nanti.
    const animated = [...story.matchAll(/(\.k-[\w-]+)\s*\{\s*animation: k-/g)].map((m) => m[1]);
    expect(animated.length).toBe(19);
    expect(animated.filter((c) => !stopped.includes(c))).toEqual([]);
  });
});
