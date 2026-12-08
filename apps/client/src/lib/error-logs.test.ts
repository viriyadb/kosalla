import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/api", () => ({ API_BASE: "https://api.test/api", apiFetch: vi.fn(), downloadWithAuth: vi.fn() }));

import { apiFetch, downloadWithAuth } from "@/lib/api";
import { downloadErrorLog, downloadErrorLogs, downloadRawLog, errorLogQuery, getErrorLog, listErrorLogs } from "./error-logs";

const fetchMock = vi.mocked(apiFetch);
const dl = vi.mocked(downloadWithAuth);

beforeEach(() => {
  fetchMock.mockReset();
  dl.mockReset();
});

describe("lib/error-logs", () => {
  it("builds the filter query", () => {
    expect(errorLogQuery({ days: 7 })).toBe("days=7");
    expect(errorLogQuery({ days: 30, q: " K7F2Q9 ", kind: "database", page: 2 })).toBe("days=30&q=K7F2Q9&kind=database&page=2");
  });

  it("lists and reads one entry", async () => {
    fetchMock.mockResolvedValueOnce({ data: [], meta: { total: 0 } });
    await listErrorLogs({ days: 1, q: "x" });
    expect(fetchMock).toHaveBeenLastCalledWith("/admin/error-logs?days=1&q=x");

    fetchMock.mockResolvedValueOnce({ data: { id: 4, ref: "K7F2Q9", trace: "#0" } });
    expect((await getErrorLog(4)).ref).toBe("K7F2Q9");
    expect(fetchMock).toHaveBeenLastCalledWith("/admin/error-logs/4");
  });

  it("downloads without the page number", async () => {
    await downloadErrorLogs({ days: 7, q: "Bell", page: 3 });
    expect(dl).toHaveBeenLastCalledWith("https://api.test/api/admin/error-logs/download?days=7&q=Bell");
    await downloadErrorLog(4);
    expect(dl).toHaveBeenLastCalledWith("https://api.test/api/admin/error-logs/download?id=4");
    await downloadRawLog("2026-12-08");
    expect(dl).toHaveBeenLastCalledWith("https://api.test/api/admin/error-logs/raw?date=2026-12-08");
  });
});
