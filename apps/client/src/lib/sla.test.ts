import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import { durationLabel, getSlaAssessment, getSlaOverdue, getSlaSettings, getTicketSla, saveSlaSettings, sideLabel } from "./sla";

const mocked = vi.mocked(apiFetch);

beforeEach(() => {
  mocked.mockReset();
});

describe("lib/sla", () => {
  it("reads and saves settings", async () => {
    mocked.mockResolvedValue({ data: { viriya_value: 4 } });
    expect(await getSlaSettings()).toEqual({ viriya_value: 4 });
    expect(mocked).toHaveBeenLastCalledWith("/portal/sla/settings");

    const payload = { viriya_value: 2, viriya_unit: "jam" as const, customer_value: 1, customer_unit: "hari" as const, business_hours: true };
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
