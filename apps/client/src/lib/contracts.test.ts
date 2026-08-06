import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getContracts,
  createContract,
  updateContract,
  deleteContract,
} from "./contracts";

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

describe("lib/contracts", () => {
  it("getContracts returns json.data", async () => {
    const fetchMock = mockFetch({ data: [{ id: 1, contract_number: "C-1" }] });

    const res = await getContracts();

    expect(res).toEqual([{ id: 1, contract_number: "C-1" }]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain("/api/admin/contracts");
  });

  it("createContract POSTs the payload", async () => {
    const fetchMock = mockFetch({ data: { id: 2 } });

    await createContract({
      organization_id: 3,
      contract_number: "C-2",
      start_date: "2026-01-01",
      end_date: "2026-12-31",
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/contracts");
    expect(init.method).toBe("POST");
    expect(init.body).toContain("C-2");
  });

  it("updateContract PUTs to the id path", async () => {
    const fetchMock = mockFetch({ data: { id: 5 } });

    await updateContract(5, { status: "terminated" });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/contracts/5");
    expect(init.method).toBe("PUT");
    expect(init.body).toContain("terminated");
  });

  it("deleteContract DELETEs the id path", async () => {
    const fetchMock = mockFetch({ message: "ok" });

    await deleteContract(7);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/contracts/7");
    expect(init.method).toBe("DELETE");
  });

  it("sends the bearer token from localStorage", async () => {
    const fetchMock = mockFetch({ data: [] });

    await getContracts();

    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers.Authorization).toBe("Bearer tok-123");
  });

  it("throws with the server message on non-ok response", async () => {
    mockFetch({ message: "Boom" }, false, 500);

    await expect(getContracts()).rejects.toThrow("Boom");
  });

  it("throws Unauthenticated when there is no token", async () => {
    localStorage.removeItem("kosalla_token");
    mockFetch({ data: [] });

    await expect(getContracts()).rejects.toThrow("Unauthenticated");
  });
});
