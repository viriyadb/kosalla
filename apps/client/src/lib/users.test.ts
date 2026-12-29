import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getUsers,
  createUser,
  updateUser,
  deleteUser,
  getMasterRoles,
  deactivateUser,
  activateUser,
} from "./users";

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

describe("lib/users", () => {
  it("getUsers GETs the users endpoint and returns parsed json", async () => {
    const fetchMock = mockFetch({ data: [{ id: 1, name: "U" }] });

    const res = await getUsers();

    expect(res).toEqual({ data: [{ id: 1, name: "U" }] });
    expect(fetchMock.mock.calls[0][0]).toContain("/api/admin/users");
  });

  it("getUsers memuat semua halaman dengan pencarian yang sama", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      const page = Number(new URL(url).searchParams.get("page") ?? 1);
      return { ok: true, status: 200, json: async () => ({ data: [{ id: page }], current_page: page, last_page: 2, total: 2 }) };
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const res = await getUsers({ search: "bob" });

    expect(res.data).toEqual([{ id: 1 }, { id: 2 }]);
    expect(fetchMock.mock.calls.map(([url]) => new URL(url).search)).toEqual(["?search=bob&page=1", "?search=bob&page=2"]);
  });

  it("getUsers encodes search and role query params", async () => {
    const fetchMock = mockFetch({ data: [] });

    await getUsers({ search: "bob", role: "admin" });

    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toContain("search=bob");
    expect(url).toContain("role=admin");
  });

  it("getUsers hanya mengirim nomor halaman bila tanpa saringan", async () => {
    const fetchMock = mockFetch({ data: [] });

    await getUsers();

    expect(new URL(fetchMock.mock.calls[0][0]).search).toBe("?page=1");
  });

  it("createUser sends a POST with the payload", async () => {
    const fetchMock = mockFetch({ data: { id: 2 } });

    await createUser({
      name: "New",
      email: "new@x",
      password: "secret",
      organization_id: 1,
      master_role_id: 3,
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/users");
    expect(init.method).toBe("POST");
    expect(init.body).toContain("new@x");
  });

  it("updateUser sends a PUT to the id path", async () => {
    const fetchMock = mockFetch({ data: { id: 5 } });

    await updateUser(5, { name: "Renamed" });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/users/5");
    expect(init.method).toBe("PUT");
    expect(init.body).toContain("Renamed");
  });

  it("deleteUser sends a DELETE to the id path", async () => {
    const fetchMock = mockFetch({ message: "ok" });

    await deleteUser(7);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/users/7");
    expect(init.method).toBe("DELETE");
  });

  it("deactivateUser POSTs the reason and unwraps data", async () => {
    const fetchMock = mockFetch({ data: { id: 7, is_active: false } });

    expect(await deactivateUser(7, "Keluar")).toEqual({ id: 7, is_active: false });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/users/7/deactivate");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ reason: "Keluar" });
  });

  it("activateUser POSTs to the activate path and unwraps data", async () => {
    const fetchMock = mockFetch({ data: { id: 7, is_active: true } });

    expect(await activateUser(7)).toEqual({ id: 7, is_active: true });

    expect(fetchMock.mock.calls[0][0]).toContain("/api/admin/users/7/activate");
  });

  it("getMasterRoles GETs the master-roles endpoint", async () => {
    const fetchMock = mockFetch({ data: [{ id: 1, name: "Admin" }] });

    await getMasterRoles();

    expect(fetchMock.mock.calls[0][0]).toContain("/api/admin/master-roles");
  });

  it("throws with the server message on non-ok response", async () => {
    mockFetch({ message: "Boom" }, false, 500);

    await expect(getUsers()).rejects.toThrow("Boom");
  });
});
