import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import { durationLabel, getSlaAssessment, getSlaOverdue, getSlaSettings, getTicketSla, saveSlaSettings, sideLabel, slaTotals } from "./sla";

const mocked = vi.mocked(apiFetch);

beforeEach(() => {
  mocked.mockReset();
});

describe("lib/sla", () => {
  it("reads and saves settings", async () => {
    mocked.mockResolvedValue({ data: { viriya_value: 4 } });
    expect(await getSlaSettings()).toEqual({ viriya_value: 4 });
    expect(mocked).toHaveBeenLastCalledWith("/portal/sla/settings");

    const payload = { viriya_value: 2, viriya_unit: "jam" as const, customer_value: 1, customer_unit: "hari" as const, business_hours: true, work_days: [1, 2, 3, 4, 5], work_start: "08:00", work_end: "17:00", holidays: [] };
    await saveSlaSettings(payload);
    expect(mocked).toHaveBeenLastCalledWith("/portal/sla/settings", { method: "PUT", body: JSON.stringify(payload) });
  });

  it("reads assessment, overdue and ticket turns", async () => {
    mocked.mockResolvedValue({ data: [{ organization: "A" }] });
    expect(await getSlaAssessment(30)).toEqual([{ organization: "A" }]);
    expect(mocked).toHaveBeenLastCalledWith("/portal/sla/assessment?days=30");
    await getSlaOverdue();
    expect(mocked).toHaveBeenLastCalledWith("/portal/sla/overdue");
    mocked.mockResolvedValue({ data: { turns: [], targets: { viriya: "4 jam kerja", customer: "3 hari kerja" } } });
    expect((await getTicketSla(7)).targets.viriya).toBe("4 jam kerja");
    expect(mocked).toHaveBeenLastCalledWith("/portal/tickets/7/sla");
  });

  it("formats durations and sides", () => {
    expect(durationLabel(45)).toBe("45 menit");
    expect(durationLabel(322)).toBe("5 jam 22 menit");
    expect(durationLabel(120)).toBe("2 jam");
    expect(durationLabel(null)).toBe("–");
    expect(sideLabel("viriya")).toBe("Menunggu Viriya");
    expect(sideLabel("customer")).toBe("Menunggu customer");
    expect(sideLabel("work")).toBe("Dikerjakan Viriya");
  });
});

describe("slaTotals", () => {
  const side = (turns: number, on_time: number, avg_minutes: number | null) => ({ turns, on_time, pct: turns ? Math.round((on_time / turns) * 100) : null, avg_minutes });
  const rows = [
    { organization_id: 1, organization: "A", viriya: side(2, 2, 10), customer: side(0, 0, null) },
    { organization_id: 2, organization: "B", viriya: side(2, 0, 30), customer: side(1, 1, 60) },
  ];

  it("adds organisations up, weighting the average by turns", () => {
    expect(slaTotals(rows, "viriya")).toEqual({ turns: 4, on_time: 2, pct: 50, avg_minutes: 20 });
    expect(slaTotals(rows, "customer")).toEqual({ turns: 1, on_time: 1, pct: 100, avg_minutes: 60 });
  });

  it("has no percentage without turns", () => {
    expect(slaTotals([], "viriya")).toEqual({ turns: 0, on_time: 0, pct: null, avg_minutes: null });
  });
});
