import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import {
  UNAVAILABLE_REASONS,
  getAvailability,
  getMemberTickets,
  markAvailable,
  markUnavailable,
  previewReassign,
  saveReassign,
  todayJakarta,
  availabilityStats
} from "./availability";

const mocked = vi.mocked(apiFetch);

beforeEach(() => {
  mocked.mockReset();
});

describe("lib/availability", () => {
  it("lists divisions and unwraps data", async () => {
    mocked.mockResolvedValue({ data: [{ id: 3, name: "Divisi Database", members: [] }] });

    expect(await getAvailability()).toEqual([{ id: 3, name: "Divisi Database", members: [] }]);
    expect(mocked).toHaveBeenCalledWith("/portal/availability");
  });

  it("marks unavailable with trimmed note (empty note → null)", async () => {
    mocked.mockResolvedValue({ message: "ok", data: null });

    await markUnavailable(3, 9, { until: "2026-12-04", reason: "Cuti", note: "  " });

    const [url, init] = mocked.mock.calls[0];
    expect(url).toBe("/portal/availability/9");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ team_group_id: 3, until: "2026-12-04", reason: "Cuti", note: null });
  });

  it("marks available again with DELETE and team id", async () => {
    mocked.mockResolvedValue({ message: "ok" });
    await markAvailable(3, 9);
    expect(mocked).toHaveBeenCalledWith("/portal/availability/9?team_group_id=3", { method: "DELETE" });
  });

  it("gets a member's active tickets", async () => {
    mocked.mockResolvedValue({ data: [{ id: 1 }] });
    expect(await getMemberTickets(3, 9)).toEqual([{ id: 1 }]);
    expect(mocked).toHaveBeenCalledWith("/portal/teams/3/members/9/tickets");
  });

  it("previews with dry_run and only sends to_user_id for one-person mode", async () => {
    mocked.mockResolvedValue({ data: [{ ticket_id: 1, to_user_id: 5 }] });

    await previewReassign(3, 9, { ticketIds: [1, 2], mode: "auto", toUserId: 5 });
    await saveReassign(3, 9, { ticketIds: [1], mode: "one", toUserId: 5 });

    expect(JSON.parse(String(mocked.mock.calls[0][1]?.body))).toEqual({ ticket_ids: [1, 2], mode: "auto", to_user_id: null, dry_run: true });
    expect(JSON.parse(String(mocked.mock.calls[1][1]?.body))).toEqual({ ticket_ids: [1], mode: "one", to_user_id: 5, dry_run: false });
    expect(mocked.mock.calls[1][0]).toBe("/portal/teams/3/members/9/reassign");
  });

  it("reasons match the server and today is computed in Jakarta time", () => {
    expect(UNAVAILABLE_REASONS).toEqual(["Cuti", "Sakit", "Dinas luar", "Lainnya"]);
    // 30 Nov 17.30 UTC = 1 Des 00.30 WIB
    expect(todayJakarta(new Date("2026-11-30T17:30:00Z"))).toBe("2026-12-01");
  });
});

describe("availabilityStats", () => {
  const m = (user_id: number, available: boolean, active_count: number) =>
    ({ user_id, name: `U${user_id}`, available, active_count, status: available ? "Tersedia" : "Cuti", is_lead: false }) as never;

  it("counts each person once even when they are in two divisions", () => {
    const teams = [
      { id: 1, name: "Tim Support", members: [m(1, true, 4), m(2, false, 2)] },
      { id: 2, name: "Tim Database", members: [m(2, false, 2), m(3, true, 1)] },
    ];
    expect(availabilityStats(teams)).toEqual({ members: 3, available: 2, away: 1, active: 7 });
  });
});
