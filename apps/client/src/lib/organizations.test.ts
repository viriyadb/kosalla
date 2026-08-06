import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getOrganizations,
  createOrganization,
  updateOrganization,
  deleteOrganization,
} from "./organizations";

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

describe("lib/organizations", () => {
  it("getOrganizations returns the data array", async () => {
    const fetchMock = mockFetch({ data: [{ id: 1, name: "Acme" }] });

    const res = await getOrganizations();

    expect(res).toEqual([{ id: 1, name: "Acme" }]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain("/api/admin/organizations");
  });

  it("createOrganization sends a POST with the payload", async () => {
    const fetchMock = mockFetch({ data: { id: 2, name: "New" } });

    await createOrganization({ name: "New" });

    const [, init] = fetchMock.mock.calls[0];
    expect(init.method).toBe("POST");
    expect(init.body).toContain("New");
  });

  it("updateOrganization sends a PUT to the id path", async () => {
    const fetchMock = mockFetch({ data: { id: 5, name: "Renamed" } });

    await updateOrganization(5, { name: "Renamed" });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/organizations/5");
    expect(init.method).toBe("PUT");
  });

  it("deleteOrganization sends a DELETE to the id path", async () => {
    const fetchMock = mockFetch({ message: "ok" });

    await deleteOrganization(7);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/organizations/7");
    expect(init.method).toBe("DELETE");
  });

  it("throws with the server message on non-ok response", async () => {
    mockFetch({ message: "Boom" }, false, 500);

    await expect(getOrganizations()).rejects.toThrow("Boom");
  });
});
