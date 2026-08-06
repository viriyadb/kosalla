import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getProductTypes,
  createProductType,
  updateProductType,
  deleteProductType,
} from "./product-types";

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

describe("lib/product-types", () => {
  it("getProductTypes hits the base path without a query string by default", async () => {
    const fetchMock = mockFetch({ data: [{ id: 1, name: "Type A" }] });

    const res = await getProductTypes();

    expect(res).toEqual({ data: [{ id: 1, name: "Type A" }] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toContain("/api/admin/product-types");
    expect(url).not.toContain("organization_id");
  });

  it("getProductTypes appends the organization_id query when provided", async () => {
    const fetchMock = mockFetch({ data: [] });

    await getProductTypes(42);

    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toContain("/api/admin/product-types?organization_id=42");
  });

  it("createProductType POSTs the payload", async () => {
    const fetchMock = mockFetch({ data: { id: 2 } });

    await createProductType({ organization_id: 3, name: "Printer", code: "PRN" });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/product-types");
    expect(init.method).toBe("POST");
    expect(init.body).toContain("Printer");
    expect(init.body).toContain("PRN");
  });

  it("updateProductType PUTs to the id path", async () => {
    const fetchMock = mockFetch({ data: { id: 5 } });

    await updateProductType(5, { name: "Renamed" });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/product-types/5");
    expect(init.method).toBe("PUT");
    expect(init.body).toContain("Renamed");
  });

  it("deleteProductType DELETEs the id path", async () => {
    const fetchMock = mockFetch({ message: "ok" });

    await deleteProductType(7);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/product-types/7");
    expect(init.method).toBe("DELETE");
  });

  it("sends the bearer token from localStorage when present", async () => {
    const fetchMock = mockFetch({ data: [] });

    await getProductTypes();

    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers.Authorization).toBe("Bearer tok-123");
  });

  it("throws with the server message on non-ok response", async () => {
    mockFetch({ message: "Boom" }, false, 500);

    await expect(getProductTypes()).rejects.toThrow("Boom");
  });
});
