import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getTeamGroups,
  createTeamGroup,
  deleteTeamGroup,
} from "./team-groups";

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

describe("lib/team-groups", () => {
  it("getTeamGroups GETs the team-groups endpoint and returns parsed json", async () => {
    const fetchMock = mockFetch({ data: [{ id: 1, name: "Alpha" }] });

    const res = await getTeamGroups();

    expect(res).toEqual({ data: [{ id: 1, name: "Alpha" }] });
    expect(fetchMock.mock.calls[0][0]).toContain("/api/admin/team-groups");
  });

  it("createTeamGroup sends a POST with the payload", async () => {
    const fetchMock = mockFetch({ data: { id: 2, name: "Beta", code: "B" } });

    await createTeamGroup({ name: "Beta", code: "B" });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/team-groups");
    expect(init.method).toBe("POST");
    expect(init.body).toContain("Beta");
  });

  it("deleteTeamGroup sends a DELETE to the id path", async () => {
    const fetchMock = mockFetch({ message: "ok" });

    await deleteTeamGroup(7);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/team-groups/7");
    expect(init.method).toBe("DELETE");
  });

  it("throws with the server message on non-ok response", async () => {
    mockFetch({ message: "Boom" }, false, 500);

    await expect(getTeamGroups()).rejects.toThrow("Boom");
  });
});
