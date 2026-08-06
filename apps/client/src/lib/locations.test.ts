import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getLocations,
  createLocation,
  updateLocation,
  deleteLocation,
} from "./locations";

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

describe("lib/locations", () => {
  it("getLocations returns the data array for the nested org path", async () => {
    const fetchMock = mockFetch({ data: [{ id: 1, name: "Site A" }] });

    const res = await getLocations(9);

    expect(res).toEqual([{ id: 1, name: "Site A" }]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain(
      "/api/admin/organizations/9/locations"
    );
  });

  it("getLocations falls back to the raw json when there is no data key", async () => {
    mockFetch([{ id: 2, name: "Raw" }]);

    const res = await getLocations(3);

    expect(res).toEqual([{ id: 2, name: "Raw" }]);
  });

  it("createLocation POSTs the payload to the nested org path", async () => {
    const fetchMock = mockFetch({ data: { id: 4, name: "New" } });

    await createLocation(9, { name: "New", address: "Jl. Test" });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/organizations/9/locations");
    expect(init.method).toBe("POST");
    expect(init.body).toContain("New");
    expect(init.body).toContain("Jl. Test");
  });

  it("updateLocation PUTs to the shallow location path", async () => {
    const fetchMock = mockFetch({ data: { id: 5, name: "Renamed" } });

    await updateLocation(5, { name: "Renamed" });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/locations/5");
    expect(init.method).toBe("PUT");
    expect(init.body).toContain("Renamed");
  });

  it("deleteLocation DELETEs the shallow location path", async () => {
    const fetchMock = mockFetch({ message: "ok" });

    await deleteLocation(7);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/locations/7");
    expect(init.method).toBe("DELETE");
  });

  it("throws with the server message on non-ok response", async () => {
    mockFetch({ message: "Boom" }, false, 500);

    await expect(getLocations(1)).rejects.toThrow("Boom");
  });

  it("throws Unauthenticated when there is no token", async () => {
    localStorage.removeItem("kosalla_token");
    mockFetch({ data: [] });

    await expect(getLocations(1)).rejects.toThrow("Unauthenticated");
  });
});
