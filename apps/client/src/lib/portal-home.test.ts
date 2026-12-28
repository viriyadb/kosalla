import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { formatMinutes } from "./portal-home";

describe("formatMinutes", () => {
  it.each([
    [null, "–"],
    [0, "0 mnt"],
    [59, "59 mnt"],
    [60, "1j 00m"],
    [125, "2j 05m"],
    [1439, "23j 59m"],
    [1440, "1 hari"],
    [1499, "1 hari"],
    // 286 jam 59 menit: dulu tampil "286j 59m".
    [17219, "11 hari 22 jam"],
  ])("%s menit → %s", (minutes, text) => {
    expect(formatMinutes(minutes)).toBe(text);
  });
});
