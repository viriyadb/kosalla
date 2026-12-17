import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const calls: { url: string; init?: RequestInit }[] = [];
const team = { id: 3, name: "RND", code: "rnd", is_active: true, is_internal_target: false };

vi.mock("@/lib/http-error", () => ({
  httpErrorMessage: () => "error",
  fetchOrExplain: vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    // Halaman memuat tim untuk organisasi pertama, jadi harus ada satu organisasi.
    const body = url.includes("/organizations")
      ? [{ id: 1, name: "Viriya" }]
      : url.includes("/team-groups/3") ? team : [team];
    return { ok: true, status: 200, json: async () => body } as unknown as Response;
  }),
}));

import TeamGroupsPage from "./page";

describe("Team Groups: tim tujuan tiket internal", () => {
  beforeEach(() => { calls.length = 0; });

  it("mencentang 'Tim tujuan tiket internal' mengirim is_internal_target", async () => {
    render(<TeamGroupsPage />);
    const box = await screen.findByRole("checkbox", { name: /tim tujuan tiket internal/i });

    fireEvent.click(box);

    await waitFor(() => {
      const put = calls.find((c) => c.init?.method === "PUT");
      expect(put?.url).toContain("/api/admin/team-groups/3");
      expect(JSON.parse(String(put?.init?.body))).toEqual({ is_internal_target: true });
    });
  });
});
