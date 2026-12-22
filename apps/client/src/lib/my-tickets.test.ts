import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import { getMyTickets, lastSenderLabel, waitingLabel, myTicketStats } from "./my-tickets";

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
    expect(await getMyTickets()).toEqual({ held: [], mentioned: [], awaitingDistribution: null });
  });

  it("maps the PM distribution queue (revisi B6)", async () => {
    const oldest = { id: 3, ticket_number: "TCK-3", subject: "Laporan kosong", priority: "high", waiting_since: "2026-12-01T02:00:00Z" };
    mocked.mockResolvedValue({ data: [], awaiting_distribution: { count: 2, oldest } });
    expect((await getMyTickets()).awaitingDistribution).toEqual({ count: 2, oldest });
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

describe("myTicketStats", () => {
  const now = new Date("2026-12-10T10:00:00Z");
  const t = (priority: string, waiting_since: string | null) => ({
    id: 1, ticket_number: null, subject: "x", priority, status: "open", organization: null, waiting_since, last_public_from: null,
  });

  it("counts held, high priority, waiting over a day and mentioned", () => {
    const lists = {
      held: [t("high", "2026-12-08T10:00:00Z"), t("high", "2026-12-10T08:00:00Z"), t("normal", "2026-12-09T09:00:00Z"), t("low", null)],
      mentioned: [t("normal", null)],
    };
    expect(myTicketStats(lists, now)).toEqual({ held: 4, high: 2, late: 0, waitingOverDay: 2, mentioned: 1 });
  });

  it("only counts tickets waiting for Viriya as waiting over a day (revisi B14)", () => {
    const old = "2026-12-08T10:00:00Z";
    const lists = {
      held: [
        { ...t("normal", old), last_public_from: "customer" as const },
        { ...t("normal", old), last_public_from: null },
        { ...t("normal", old), last_public_from: "viriya" as const },
        { ...t("normal", "2026-12-10T08:00:00Z"), last_public_from: "customer" as const },
      ],
      mentioned: [],
    };
    expect(myTicketStats(lists, now).waitingOverDay).toBe(2);
  });
  it("counts held tickets past their SLA (Viriya's turn, late)", () => {
    const lists = {
      held: [
        { ...t("normal", null), sla: { side: "viriya" as const, minutes_left: -5, late: true } },
        { ...t("normal", null), sla: { side: "viriya" as const, minutes_left: 30, late: false } },
        { ...t("normal", null), sla: { side: "customer" as const, minutes_left: -5, late: true } },
        { ...t("normal", null), sla: null },
      ],
      mentioned: [],
    };
    expect(myTicketStats(lists, now).late).toBe(1);
  });
});
