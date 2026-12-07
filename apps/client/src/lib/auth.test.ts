import { describe, it, expect, vi, beforeEach } from "vitest";
import { login, me, logout, updateProfile, changePassword } from "./auth";

function mockFetch(data: unknown, ok = true, status = 200) {
  const fn = vi.fn().mockResolvedValue({
    ok,
    status,
    json: async () => data,
  });
  global.fetch = fn as unknown as typeof fetch;
  return fn;
}

function findCall(fetchMock: ReturnType<typeof vi.fn>, substr: string) {
  return fetchMock.mock.calls.find(([url]) => String(url).includes(substr));
}

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("lib/auth login", () => {
  it("POSTs credentials, stores the token, and sets the session cookie", async () => {
    const fetchMock = mockFetch({ token: "abc", user: { id: 1 } });

    const res = await login("a@b.com", "secret");

    expect(res).toEqual({ token: "abc", user: { id: 1 } });
    // side effect: token persisted for client-side api.ts
    expect(localStorage.getItem("kosalla_token")).toBe("abc");

    const loginCall = findCall(fetchMock, "/auth/login")!;
    expect(loginCall[1].method).toBe("POST");
    expect(loginCall[1].body).toContain("a@b.com");

    // second fetch sets the httpOnly session cookie
    expect(findCall(fetchMock, "/api/session")).toBeTruthy();
  });

  it("throws the server message and does not store a token on failure", async () => {
    mockFetch({ message: "Bad credentials" }, false, 401);

    await expect(login("a@b.com", "x")).rejects.toThrow("Bad credentials");
    expect(localStorage.getItem("kosalla_token")).toBeNull();
  });

  it("throws when the response has no token", async () => {
    mockFetch({ user: { id: 1 } });
    await expect(login("a@b.com", "x")).rejects.toThrow("missing token");
  });

  it("sends the captcha token as captcha_token when given", async () => {
    const fetchMock = mockFetch({ token: "abc", user: { id: 1 } });

    await login("a@b.com", "secret", "tok-1");

    expect(JSON.parse(findCall(fetchMock, "/auth/login")![1].body)).toEqual({
      email: "a@b.com",
      password: "secret",
      device_name: "web",
      captcha_token: "tok-1",
    });
  });
});

describe("lib/auth me", () => {
  it("GETs /auth/me with Bearer token and returns the payload", async () => {
    localStorage.setItem("kosalla_token", "tok");
    const fetchMock = mockFetch({ user: { id: 5 } });

    const res = await me();

    expect(res).toEqual({ user: { id: 5 } });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/auth/me");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
  });

  it("throws Unauthenticated when there is no token", async () => {
    const fetchMock = mockFetch({});
    await expect(me()).rejects.toThrow("Unauthenticated");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("clears the token and throws on a non-ok response", async () => {
    localStorage.setItem("kosalla_token", "tok");
    mockFetch({ message: "expired" }, false, 401);

    await expect(me()).rejects.toThrow("expired");
    expect(localStorage.getItem("kosalla_token")).toBeNull();
  });
});

describe("lib/auth logout", () => {
  it("calls the logout endpoint, clears the token and session cookie when a token exists", async () => {
    localStorage.setItem("kosalla_token", "tok");
    const fetchMock = mockFetch({ ok: true });

    await logout();

    expect(localStorage.getItem("kosalla_token")).toBeNull();
    expect(findCall(fetchMock, "/auth/logout")).toBeTruthy();
    expect(findCall(fetchMock, "/api/session")).toBeTruthy();
  });

  it("skips the logout endpoint but still clears the session cookie when no token", async () => {
    const fetchMock = mockFetch({ ok: true });

    await logout();

    expect(findCall(fetchMock, "/auth/logout")).toBeUndefined();
    expect(findCall(fetchMock, "/api/session")).toBeTruthy();
  });
});

describe("lib/auth updateProfile", () => {
  it("PUTs the profile payload with Bearer token", async () => {
    localStorage.setItem("kosalla_token", "tok");
    const fetchMock = mockFetch({ user: { id: 1, city: "Jakarta" } });

    const res = await updateProfile({ city: "Jakarta" });

    expect(res).toEqual({ user: { id: 1, city: "Jakarta" } });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/auth/profile");
    expect(init.method).toBe("PUT");
    expect(init.body).toContain("Jakarta");
  });

  it("throws Unauthenticated without a token", async () => {
    await expect(updateProfile({ city: "X" })).rejects.toThrow("Unauthenticated");
  });

  it("surfaces a field validation error message", async () => {
    localStorage.setItem("kosalla_token", "tok");
    mockFetch({ errors: { phone: ["Phone is invalid"] } }, false, 422);

    await expect(updateProfile({ phone: "bad" })).rejects.toThrow("Phone is invalid");
  });
});

describe("lib/auth changePassword", () => {
  it("POSTs the password change payload with Bearer token", async () => {
    localStorage.setItem("kosalla_token", "tok");
    const fetchMock = mockFetch({ message: "ok" });

    await changePassword("old", "new1", "new1");

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/auth/change-password");
    expect(init.method).toBe("POST");
    expect(init.body).toContain("current_password");
  });

  it("throws Unauthenticated without a token", async () => {
    await expect(changePassword("a", "b", "b")).rejects.toThrow("Unauthenticated");
  });

  it("surfaces the current_password validation error", async () => {
    localStorage.setItem("kosalla_token", "tok");
    mockFetch({ errors: { current_password: ["Wrong password"] } }, false, 422);

    await expect(changePassword("bad", "new1", "new1")).rejects.toThrow("Wrong password");
  });
});
