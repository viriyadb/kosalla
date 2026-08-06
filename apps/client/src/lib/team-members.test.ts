import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getTeamGroups,
  getUsers,
  getMembers,
  addMember,
  updateMember,
  removeMember,
} from "./team-members";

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

describe("lib/team-members", () => {
  it("getTeamGroups returns json.data when present", async () => {
    const fetchMock = mockFetch({ data: [{ id: 1, name: "Alpha", code: "A" }] });

    const res = await getTeamGroups();

    expect(res).toEqual([{ id: 1, name: "Alpha", code: "A" }]);
    expect(fetchMock.mock.calls[0][0]).toContain("/api/admin/team-groups");
  });

  it("getTeamGroups falls back to the raw json when no data key", async () => {
    mockFetch([{ id: 2, name: "Beta", code: "B" }]);

    const res = await getTeamGroups();

    expect(res).toEqual([{ id: 2, name: "Beta", code: "B" }]);
  });

  it("getUsers GETs users/all and returns json.data", async () => {
    const fetchMock = mockFetch({ data: [{ id: 3, name: "U", email: "u@x" }] });

    const res = await getUsers();

    expect(res).toEqual([{ id: 3, name: "U", email: "u@x" }]);
    expect(fetchMock.mock.calls[0][0]).toContain("/api/admin/users/all");
  });

  it("getUsers returns [] when json has no data key", async () => {
    mockFetch({});

    const res = await getUsers();

    expect(res).toEqual([]);
  });

  it("getMembers GETs the members path and prefers json.members", async () => {
    const fetchMock = mockFetch({ members: [{ id: 4 }] });

    const res = await getMembers(10);

    expect(res).toEqual([{ id: 4 }]);
    expect(fetchMock.mock.calls[0][0]).toContain(
      "/api/admin/team-groups/10/members"
    );
  });

  it("getMembers falls back to json.data then []", async () => {
    mockFetch({ data: [{ id: 5 }] });
    expect(await getMembers(10)).toEqual([{ id: 5 }]);

    mockFetch({});
    expect(await getMembers(10)).toEqual([]);
  });

  it("addMember POSTs user_id and role to the members path", async () => {
    const fetchMock = mockFetch({ message: "ok" });

    await addMember(10, 5, "team-lead");

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/team-groups/10/members");
    expect(init.method).toBe("POST");
    expect(init.body).toContain("team-lead");
    expect(init.body).toContain("5");
  });

  it("addMember defaults role to engineer-staff", async () => {
    const fetchMock = mockFetch({ message: "ok" });

    await addMember(10, 5);

    expect(fetchMock.mock.calls[0][1].body).toContain("engineer-staff");
  });

  it("updateMember PUTs to the member id path with the payload", async () => {
    const fetchMock = mockFetch({ message: "ok" });

    await updateMember(10, 5, { is_active: false });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/team-groups/10/members/5");
    expect(init.method).toBe("PUT");
    expect(init.body).toContain("is_active");
  });

  it("removeMember DELETEs the member id path", async () => {
    const fetchMock = mockFetch({ message: "ok" });

    await removeMember(10, 5);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/team-groups/10/members/5");
    expect(init.method).toBe("DELETE");
  });

  it("throws with the server message on non-ok response", async () => {
    mockFetch({ message: "Boom" }, false, 500);

    await expect(getTeamGroups()).rejects.toThrow("Boom");
  });
});
