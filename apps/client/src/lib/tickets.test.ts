import { describe, it, expect, vi, beforeEach } from "vitest";
import { listPortalTickets, createPortalTicket } from "./tickets";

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
  localStorage.clear();
});

describe("lib/tickets", () => {
  it("listPortalTickets GETs the portal tickets endpoint with Bearer token", async () => {
    localStorage.setItem("kosalla_token", "tok-123");
    const fetchMock = mockFetch({ data: [{ id: 1, subject: "Hi" }] });

    const res = await listPortalTickets();

    expect(res).toEqual({ data: [{ id: 1, subject: "Hi" }] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/portal/tickets");
    // default method (GET) — no method passed
    expect(init.method).toBeUndefined();
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok-123");
  });

  it("createPortalTicket POSTs the payload as JSON", async () => {
    localStorage.setItem("kosalla_token", "tok-123");
    const fetchMock = mockFetch({ data: { id: 9 } });

    const payload = { subject: "Broken", description: "Please fix", priority: "high" as const };
    const res = await createPortalTicket(payload);

    expect(res).toEqual({ data: { id: 9 } });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/portal/tickets");
    expect(init.method).toBe("POST");
    expect(init.body).toContain("Broken");
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe("application/json");
  });

  it("throws Unauthenticated when no token is present (no fetch made)", async () => {
    const fetchMock = mockFetch({});

    await expect(listPortalTickets()).rejects.toThrow("Unauthenticated");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("throws the server message on a non-ok response", async () => {
    localStorage.setItem("kosalla_token", "tok-123");
    mockFetch({ message: "Boom" }, false, 500);

    await expect(listPortalTickets()).rejects.toThrow("Boom");
  });

  it("throws a generic message when non-ok body has no message", async () => {
    localStorage.setItem("kosalla_token", "tok-123");
    mockFetch(null, false, 503);

    await expect(listPortalTickets()).rejects.toThrow("Terjadi gangguan di server");
  });
});
