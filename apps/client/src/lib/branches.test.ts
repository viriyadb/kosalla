import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  listBranches,
  createBranch,
  updateBranch,
  deleteBranch,
} from "./branches";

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
  localStorage.setItem("kosalla_token", "tok-123");
});

describe("lib/branches", () => {
  it("listBranches returns the data array for the nested org path", async () => {
    const fetchMock = mockFetch({ data: [{ id: 1, name: "HQ" }] });

    const res = await listBranches(9);

    expect(res).toEqual([{ id: 1, name: "HQ" }]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain(
      "/api/admin/organizations/9/branches"
    );
  });

  it("listBranches falls back to the raw json when there is no data key", async () => {
    mockFetch([{ id: 2, name: "Raw" }]);

    const res = await listBranches(3);

    expect(res).toEqual([{ id: 2, name: "Raw" }]);
  });

  it("createBranch POSTs the payload to the nested org path", async () => {
    const fetchMock = mockFetch({ data: { id: 4, name: "New" } });

    await createBranch(9, { name: "New", code: "BR-1" });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/organizations/9/branches");
    expect(init.method).toBe("POST");
    expect(init.body).toContain("New");
    expect(init.body).toContain("BR-1");
  });

  it("updateBranch PUTs to the shallow branch path", async () => {
    const fetchMock = mockFetch({ data: { id: 5, name: "Renamed" } });

    await updateBranch(5, { name: "Renamed" });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/branches/5");
    expect(init.method).toBe("PUT");
    expect(init.body).toContain("Renamed");
  });

  it("deleteBranch DELETEs the shallow branch path", async () => {
    const fetchMock = mockFetch({ message: "ok" });

    await deleteBranch(7);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/branches/7");
    expect(init.method).toBe("DELETE");
  });

  it("sends the bearer token from localStorage", async () => {
    const fetchMock = mockFetch({ data: [] });

    await listBranches(1);

    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers.Authorization).toBe("Bearer tok-123");
  });

  it("throws with the server message on non-ok response", async () => {
    mockFetch({ message: "Boom" }, false, 500);

    await expect(listBranches(1)).rejects.toThrow("Boom");
  });

  it("throws Unauthenticated when there is no token", async () => {
    localStorage.removeItem("kosalla_token");
    mockFetch({ data: [] });

    await expect(listBranches(1)).rejects.toThrow("Unauthenticated");
  });
});
