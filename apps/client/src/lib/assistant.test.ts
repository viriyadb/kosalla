import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import { getAiCapabilities, sourcesText } from "./assistant";

const api = vi.mocked(apiFetch);
const caps = { assistant: true, draft: false, summary: false, topics: false };

beforeEach(() => {
  api.mockReset();
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe("getAiCapabilities", () => {
  it("retries when the first request fails (server busy)", async () => {
    api.mockRejectedValueOnce(new Error("fetch failed")).mockResolvedValueOnce(caps);

    const p = getAiCapabilities();
    await vi.advanceTimersByTimeAsync(2000);

    await expect(p).resolves.toEqual(caps);
    expect(api).toHaveBeenCalledTimes(2);
  });

  it("does not retry a 403 and gives up after three failures", async () => {
    api.mockRejectedValueOnce(Object.assign(new Error("Forbidden"), { status: 403 }));
    await expect(getAiCapabilities()).rejects.toThrow("Forbidden");
    expect(api).toHaveBeenCalledTimes(1);

    api.mockReset().mockRejectedValue(new Error("fetch failed"));
    const p = getAiCapabilities();
    const settled = p.catch((e: Error) => e.message);
    await vi.advanceTimersByTimeAsync(10000);
    expect(await settled).toBe("fetch failed");
    expect(api).toHaveBeenCalledTimes(3);
  });
});

describe("sourcesText dengan batas", () => {
  const six = ["A", "B", "C", "D", "E", "F"].map((title) => ({ type: "kb" as const, title, page: null }));

  it("tanpa batas menampilkan semua sumber (tampilan staf)", () => {
    expect(sourcesText(six)).toBe("A · B · C · D · E · F");
  });

  it("dengan batas menyingkat sisanya supaya baris sumber tidak lebih panjang dari jawabannya", () => {
    expect(sourcesText(six, 3)).toBe("A · B · C · dan 3 lainnya");
    expect(sourcesText(six.slice(0, 3), 3)).toBe("A · B · C");
    expect(sourcesText([{ type: "document", title: "manual.pdf", page: 4 }], 3)).toBe("manual.pdf hlm. 4");
  });
});
