import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { useClientSession } from "./useClientSession";

function mockFetch(data: unknown, status = 200) {
  const fn = vi.fn().mockResolvedValue({
    ok: status < 400,
    status,
    json: async () => data,
  });
  global.fetch = fn as unknown as typeof fetch;
  return fn;
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("hooks/useClientSession", () => {
  it("starts in a loading state", () => {
    mockFetch({ ok: true, me: null });
    const { result } = renderHook(() => useClientSession());
    expect(result.current.loading).toBe(true);
    expect(result.current.session).toBeNull();
  });

  it("resolves the session and derives user + perms", async () => {
    mockFetch({
      ok: true,
      me: { user: { id: 1, can_create: true, can_review: false, can_publish: true } },
    });

    const { result } = renderHook(() => useClientSession());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.session).toMatchObject({ ok: true });
    expect(result.current.user).toMatchObject({ id: 1 });
    expect(result.current.perms).toEqual({
      canCreate: true,
      canReview: false,
      canPublish: true,
    });
  });

  it("unwraps a plain me object (no nested user)", async () => {
    mockFetch({ ok: true, me: { id: 42, can_publish: true } });

    const { result } = renderHook(() => useClientSession());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.user).toMatchObject({ id: 42 });
    expect(result.current.perms.canPublish).toBe(true);
  });

  it("yields null user and all-false perms on a 401", async () => {
    mockFetch({}, 401);

    const { result } = renderHook(() => useClientSession());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.user).toBeNull();
    expect(result.current.perms).toEqual({
      canCreate: false,
      canReview: false,
      canPublish: false,
    });
  });

  it("degrades gracefully when fetch rejects", async () => {
    const fn = vi.fn().mockRejectedValue(new Error("network down"));
    global.fetch = fn as unknown as typeof fetch;

    const { result } = renderHook(() => useClientSession());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.session).toEqual({ ok: false });
    expect(result.current.user).toBeNull();
    expect(result.current.perms.canCreate).toBe(false);
  });
});
