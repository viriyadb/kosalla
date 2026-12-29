import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getInventoryItemsByOrg,
  createInventoryItem,
  updateInventoryItem,
  deleteInventoryItem,
  getMasterProducts,
  createMasterProduct,
  updateMasterProduct,
  deleteMasterProduct,
} from "./inventory-items";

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

describe("lib/inventory-items", () => {
  it("getInventoryItemsByOrg GETs the org inventory-items path", async () => {
    const fetchMock = mockFetch({ data: [{ id: 1 }] });

    const res = await getInventoryItemsByOrg(3);

    expect(res).toEqual({ data: [{ id: 1 }] });
    expect(fetchMock.mock.calls[0][0]).toContain(
      "/api/admin/organizations/3/inventory-items"
    );
  });

  it.each([
    ["getInventoryItemsByOrg", () => getInventoryItemsByOrg(3)],
    ["getMasterProducts", () => getMasterProducts()],
  ])("%s memuat semua halaman", async (_nama, panggil) => {
    global.fetch = vi.fn(async (url: string) => {
      const page = Number(new URL(url).searchParams.get("page") ?? 1);
      return { ok: true, status: 200, json: async () => ({ data: [{ id: page }], current_page: page, last_page: 2 }) };
    }) as unknown as typeof fetch;

    expect((await panggil()).data).toEqual([{ id: 1 }, { id: 2 }]);
  });

  it("createInventoryItem POSTs to the org path with payload", async () => {
    const fetchMock = mockFetch({ data: { id: 2 } });

    await createInventoryItem(3, { master_product_id: 11, is_active: true });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/organizations/3/inventory-items");
    expect(init.method).toBe("POST");
    expect(init.body).toContain("11");
  });

  it("updateInventoryItem PUTs to the item id path", async () => {
    const fetchMock = mockFetch({ data: { id: 5 } });

    await updateInventoryItem(5, { is_active: false });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/inventory-items/5");
    expect(init.method).toBe("PUT");
    expect(init.body).toContain("is_active");
  });

  it("deleteInventoryItem DELETEs the item id path", async () => {
    const fetchMock = mockFetch({ message: "ok" });

    await deleteInventoryItem(9);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/inventory-items/9");
    expect(init.method).toBe("DELETE");
  });

  it("getMasterProducts GETs the master-products endpoint", async () => {
    const fetchMock = mockFetch({ data: [{ id: 1 }] });

    await getMasterProducts();

    expect(fetchMock.mock.calls[0][0]).toContain("/api/admin/master-products");
  });

  it("createMasterProduct POSTs with the payload", async () => {
    const fetchMock = mockFetch({ data: { id: 2, name: "Router" } });

    await createMasterProduct({ name: "Router", product_type: "device" });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/master-products");
    expect(init.method).toBe("POST");
    expect(init.body).toContain("Router");
  });

  it("updateMasterProduct PUTs to the id path", async () => {
    const fetchMock = mockFetch({ data: { id: 4 } });

    await updateMasterProduct(4, { name: "Renamed" });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/master-products/4");
    expect(init.method).toBe("PUT");
    expect(init.body).toContain("Renamed");
  });

  it("deleteMasterProduct DELETEs the id path", async () => {
    const fetchMock = mockFetch({ message: "ok" });

    await deleteMasterProduct(6);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/master-products/6");
    expect(init.method).toBe("DELETE");
  });

  it("throws with the server message on non-ok response", async () => {
    mockFetch({ message: "Boom" }, false, 500);

    await expect(getMasterProducts()).rejects.toThrow("Boom");
  });
});
