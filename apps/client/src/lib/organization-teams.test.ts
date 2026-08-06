import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getOrganizations,
  getTeamGroups,
  getOrgTeams,
  attachTeam,
  detachTeam,
} from "./organization-teams";

function mockFetch(data: unknown, ok = true, status = 200) {
  const fn = vi.fn().mockResolvedValue({
    ok,
    status,
    json: async () => data,
  });
  global.fetch = fn as unknown as typeof fetch;
  return fn;
}

const TOKEN = "tok-123";

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("lib/organization-teams", () => {
  it("getOrganizations returns the data array", async () => {
    const fetchMock = mockFetch({ data: [{ id: 1, name: "Acme" }] });

    const res = await getOrganizations(TOKEN);

    expect(res).toEqual([{ id: 1, name: "Acme" }]);
    expect(fetchMock.mock.calls[0][0]).toContain("/api/admin/organizations");
  });

  it("getOrganizations unwraps a bare array response", async () => {
    mockFetch([{ id: 9, name: "Bare" }]);

    const res = await getOrganizations(TOKEN);

    expect(res).toEqual([{ id: 9, name: "Bare" }]);
  });

  it("getTeamGroups returns the data array from the team-groups path", async () => {
    const fetchMock = mockFetch({ data: [{ id: 2, name: "Team", code: "T" }] });

    const res = await getTeamGroups(TOKEN);

    expect(res).toEqual([{ id: 2, name: "Team", code: "T" }]);
    expect(fetchMock.mock.calls[0][0]).toContain("/api/admin/team-groups");
  });

  it("getOrgTeams returns the attached array when present", async () => {
    const fetchMock = mockFetch({
      attached: [{ id: 3, name: "Attached", code: "A" }],
      available: [],
    });

    const res = await getOrgTeams(TOKEN, 8);

    expect(res).toEqual([{ id: 3, name: "Attached", code: "A" }]);
    expect(fetchMock.mock.calls[0][0]).toContain(
      "/api/admin/organizations/8/teams"
    );
  });

  it("getOrgTeams falls back to a plain data array", async () => {
    mockFetch({ data: [{ id: 4, name: "Plain", code: "P" }] });

    const res = await getOrgTeams(TOKEN, 8);

    expect(res).toEqual([{ id: 4, name: "Plain", code: "P" }]);
  });

  it("attachTeam POSTs the team_group_id to the org teams path", async () => {
    const fetchMock = mockFetch({ message: "ok" });

    await attachTeam(TOKEN, 8, 55);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/organizations/8/teams");
    expect(init.method).toBe("POST");
    expect(init.body).toContain("55");
    expect(init.body).toContain("team_group_id");
  });

  it("detachTeam DELETEs the nested team-group path", async () => {
    const fetchMock = mockFetch({ message: "ok" });

    await detachTeam(TOKEN, 8, 55);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/organizations/8/teams/55");
    expect(init.method).toBe("DELETE");
  });

  it("adds the bearer token header when a token is supplied", async () => {
    const fetchMock = mockFetch({ data: [] });

    await getOrganizations(TOKEN);

    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers.Authorization).toBe(`Bearer ${TOKEN}`);
  });

  it("omits the Authorization header when token is null", async () => {
    const fetchMock = mockFetch({ data: [] });

    await getOrganizations(null);

    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers.Authorization).toBeUndefined();
  });

  it("throws with the server message on non-ok response", async () => {
    mockFetch({ message: "Boom" }, false, 500);

    await expect(getOrganizations(TOKEN)).rejects.toThrow("Boom");
  });
});
