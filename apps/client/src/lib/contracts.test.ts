import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getContracts,
  createContract,
  updateContract,
  deleteContract,
  getContractAttention,
  saveContractFollowup,
  renewStartDate,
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
  it("getContracts membaca paginator { data: { data } } dan mengembalikan { data: baris }", async () => {
    const fetchMock = mockFetch({ data: { data: [{ id: 1, contract_number: "C-1" }], current_page: 1, last_page: 1 } });

    const res = await getContracts();

    expect(res).toEqual({ data: [{ id: 1, contract_number: "C-1" }] });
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

  it("keeps the 422 field errors so the form can show them under the field (revisi F2)", async () => {
    mockFetch({ message: "Nomor kontrak UJI-001 sudah dipakai.", errors: { contract_number: ["Nomor kontrak UJI-001 sudah dipakai."] } }, false, 422);

    const err = (await createContract({ organization_id: 2, contract_number: "UJI-001", start_date: "2026-12-01", end_date: "2027-12-01" }).catch((e) => e)) as Error & {
      status?: number;
      errors?: Record<string, string[]>;
    };
    expect(err.message).toBe("Nomor kontrak UJI-001 sudah dipakai.");
    expect(err.status).toBe(422);
    expect(err.errors?.contract_number[0]).toBe("Nomor kontrak UJI-001 sudah dipakai.");
  });

  it("throws Unauthenticated when there is no token", async () => {
    localStorage.removeItem("kosalla_token");
    mockFetch({ data: [] });

    await expect(getContracts()).rejects.toThrow("Unauthenticated");
  });
});

describe("lib/contracts pengingat (fitur 20)", () => {
  it("getContractAttention returns rows and counts", async () => {
    const fetchMock = mockFetch({ data: [{ contract_id: 1 }], counts: { expired: 1, soon: 0, reminder: 0, total: 1 } });

    expect(await getContractAttention()).toEqual({ rows: [{ contract_id: 1 }], counts: { expired: 1, soon: 0, reminder: 0, total: 1 } });
    expect(fetchMock.mock.calls[0][0]).toContain("/api/admin/contracts/attention");
  });

  it("saveContractFollowup PUTs status and note", async () => {
    const fetchMock = mockFetch({ data: { id: 4 } });

    await saveContractFollowup(4, "waiting_po", "PO Jumat");

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/contracts/4/followup");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body)).toEqual({ status: "waiting_po", note: "PO Jumat" });
  });

  it("renewal starts the day after the old end date", () => {
    expect(renewStartDate("2026-12-31")).toBe("2027-01-01");
    expect(renewStartDate("2026-02-28")).toBe("2026-03-01");
  });
});
