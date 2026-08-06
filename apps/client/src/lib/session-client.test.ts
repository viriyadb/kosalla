import { describe, it, expect, vi, beforeEach } from "vitest";
import { pickUser, getPerms, fetchSessionClient } from "./session-client";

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

describe("lib/session-client pickUser", () => {
  it("unwraps a { user } envelope", () => {
    expect(pickUser({ user: { id: 1 } })).toEqual({ id: 1 });
  });

  it("returns the object itself when not wrapped", () => {
    expect(pickUser({ id: 2 })).toEqual({ id: 2 });
  });

  it("returns null for nullish input", () => {
    expect(pickUser(null)).toBeNull();
    expect(pickUser(undefined)).toBeNull();
  });
});

describe("lib/session-client getPerms", () => {
  it("coerces permission flags to booleans", () => {
    expect(getPerms({ can_create: 1, can_review: true, can_publish: 0 })).toEqual({
      canCreate: true,
      canReview: true,
      canPublish: false,
    });
  });

  it("defaults all perms to false for empty/nullish user", () => {
    expect(getPerms(null)).toEqual({
      canCreate: false,
      canReview: false,
      canPublish: false,
    });
  });
});

describe("lib/session-client fetchSessionClient", () => {
  it("POSTs /api/session with credentials and returns the parsed session", async () => {
    const fetchMock = mockFetch({ ok: true, role: "admin", me: { id: 1 } });

    const res = await fetchSessionClient();

    expect(res).toEqual({ ok: true, role: "admin", me: { id: 1 } });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/session");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("include");
  });

  it("returns an unauthenticated shape on 401 without reading the body", async () => {
    mockFetch(null, false, 401);

    const res = await fetchSessionClient();

    expect(res).toEqual({ ok: false, role: null, me: null });
  });

  it("falls back to an unauthenticated shape when the body is not JSON", async () => {
    const fn = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => {
        throw new Error("bad json");
      },
    });
    global.fetch = fn as unknown as typeof fetch;

    const res = await fetchSessionClient();

    expect(res).toEqual({ ok: false, role: null, me: null });
  });
});
