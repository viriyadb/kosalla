import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getEngineers,
  getEngineerCandidates,
  createEngineer,
  deleteEngineer,
} from "./engineers";

function mockFetch(data: unknown, ok = true, status = 200) {
  const fn = vi.fn().mockResolvedValue({
    ok,
    status,
    json: async () => data,
  });
  global.fetch = fn as unknown as typeof fetch;
  return fn;
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("lib/engineers", () => {
  it("getEngineers GETs the engineers endpoint and returns parsed json", async () => {
    const fetchMock = mockFetch({ data: [{ id: 1, name: "Eng" }] });

    const res = await getEngineers();

    expect(res).toEqual({ data: [{ id: 1, name: "Eng" }] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain("/api/admin/engineers");
  });

  it("getEngineerCandidates GETs the candidates endpoint", async () => {
    const fetchMock = mockFetch({ data: [{ id: 9 }] });

    await getEngineerCandidates();

    expect(fetchMock.mock.calls[0][0]).toContain("/api/admin/engineers/candidates");
  });

  it("createEngineer sends a POST with the payload", async () => {
    const fetchMock = mockFetch({ data: { id: 2, user_id: 5 } });

    await createEngineer({ user_id: 5 });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/engineers");
    expect(init.method).toBe("POST");
    expect(init.body).toContain("5");
  });

  it("deleteEngineer sends a DELETE to the id path", async () => {
    const fetchMock = mockFetch({ message: "ok" });

    await deleteEngineer(7);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/engineers/7");
    expect(init.method).toBe("DELETE");
  });

  it("throws with the server message on non-ok response", async () => {
    mockFetch({ message: "Boom" }, false, 500);

    await expect(getEngineers()).rejects.toThrow("Boom");
  });
});
