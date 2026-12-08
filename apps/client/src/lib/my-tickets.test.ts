import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import { getMyTickets, lastSenderLabel, waitingLabel } from "./my-tickets";

const mocked = vi.mocked(apiFetch);

beforeEach(() => {
  mocked.mockReset();
});

describe("lib/my-tickets", () => {
  it("GETs held and mentioned tickets and keeps the server order", async () => {
    mocked.mockResolvedValue({ data: [{ id: 2 }, { id: 1 }], mentioned: [{ id: 5, mentioned_by: "Sari" }] });
    const res = await getMyTickets();
    expect(res.held.map((t) => t.id)).toEqual([2, 1]);
    expect(res.mentioned.map((t) => t.mentioned_by)).toEqual(["Sari"]);
    expect(mocked).toHaveBeenCalledWith("/portal/my-tickets");
  });

  it("treats a missing mentioned list as empty", async () => {
    mocked.mockResolvedValue({ data: [] });
    expect(await getMyTickets()).toEqual({ held: [], mentioned: [] });
  });

  it("formats waiting time in minutes, hours, days", () => {
    const now = new Date("2026-12-01T03:00:00Z");
    expect(waitingLabel("2026-12-01T02:25:00Z", now)).toBe("35 menit");
    expect(waitingLabel("2026-11-30T22:00:00Z", now)).toBe("5 jam");
    expect(waitingLabel("2026-11-28T03:00:00Z", now)).toBe("3 hari");
    expect(waitingLabel(null, now)).toBe("–");
  });

  it("labels the last sender", () => {
    expect(lastSenderLabel("customer")).toBe("Customer");
    expect(lastSenderLabel("viriya")).toBe("Viriya");
    expect(lastSenderLabel(null)).toBe("Belum ada balasan");
  });
});
