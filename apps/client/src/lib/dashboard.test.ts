import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  fetchOrgTickets,
  exportOrgTickets,
  buildMetrics,
  formatHours,
  formatDurationShort,
  formatClock,
  STATUS_META,
  type DashboardData,
} from "./dashboard";
import { downloadWithAuth } from "@/lib/api";

// downloadWithAuth touches the DOM / real fetch — stub it out.
vi.mock("@/lib/api", () => ({
  downloadWithAuth: vi.fn().mockResolvedValue(undefined),
}));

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
  vi.clearAllMocks();
  localStorage.clear();
});

describe("lib/dashboard fetchOrgTickets", () => {
  it("GETs the org tickets endpoint and returns normalized tickets + summary", async () => {
    localStorage.setItem("kosalla_token", "tok-1");
    const fetchMock = mockFetch({
      data: [{ id: 1 }, { id: 2 }],
      sla_summary: { total: 2, open: 1, closed: 1 },
    });

    const res = await fetchOrgTickets(42);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/organizations/42/tickets");
    expect(url).toContain("per_page=200");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok-1");
    expect(res.tickets).toEqual([{ id: 1 }, { id: 2 }]);
    expect(res.summary).toEqual({ total: 2, open: 1, closed: 1 });
  });

  it("normalizes a bare array response and defaults summary to null", async () => {
    localStorage.setItem("kosalla_token", "tok-1");
    mockFetch([{ id: 5 }]);

    const res = await fetchOrgTickets(1);

    expect(res.tickets).toEqual([{ id: 5 }]);
    expect(res.summary).toBeNull();
  });

  it("normalizes a nested paginator (data.data) response", async () => {
    localStorage.setItem("kosalla_token", "tok-1");
    mockFetch({ data: { data: [{ id: 7 }] } });

    const res = await fetchOrgTickets(1);

    expect(res.tickets).toEqual([{ id: 7 }]);
  });

  it("throws Unauthenticated when no token", async () => {
    const fetchMock = mockFetch({});
    await expect(fetchOrgTickets(1)).rejects.toThrow("Unauthenticated");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("throws server message on non-ok", async () => {
    localStorage.setItem("kosalla_token", "tok-1");
    mockFetch({ message: "Nope" }, false, 403);
    await expect(fetchOrgTickets(1)).rejects.toThrow("Nope");
  });
});

describe("lib/dashboard exportOrgTickets", () => {
  it("builds the export URL with query params and delegates to downloadWithAuth", async () => {
    await exportOrgTickets(
      9,
      { from: "2026-01-01", to: "2026-01-31", status: "closed" },
      "report.xlsx"
    );

    expect(downloadWithAuth).toHaveBeenCalledTimes(1);
    const [url, filename] = (downloadWithAuth as any).mock.calls[0];
    expect(url).toContain("/api/admin/organizations/9/tickets/export");
    expect(url).toContain("from=2026-01-01");
    expect(url).toContain("to=2026-01-31");
    expect(url).toContain("status=closed");
    expect(filename).toBe("report.xlsx");
  });

  it("omits the query string entirely when no options are supplied", async () => {
    await exportOrgTickets(3, {}, "empty.xlsx");

    const [url] = (downloadWithAuth as any).mock.calls[0];
    expect(url).toContain("/api/admin/organizations/3/tickets/export");
    expect(url).not.toContain("?");
  });
});

describe("lib/dashboard buildMetrics", () => {
  it("maps backend summary into metrics and sorts activity newest-first", () => {
    const data: DashboardData = {
      tickets: [
        {
          id: 1,
          subject: "Old",
          created_at: "2026-01-01 10:00:00",
          creator: { name: "Alice" },
          closed_at: "2026-01-01 12:00:00",
          closed_by_name: "Bob",
          duration_ms: 7_200_000,
          sla_status: "within",
        } as any,
        {
          id: 2,
          subject: "New",
          created_at: "2026-02-01 10:00:00",
          sla_status: "breached",
        } as any,
      ],
      summary: {
        total: 2,
        open: 1,
        closed: 1,
        resolved_count: 1,
        within_sla: 1,
        breached_sla: 1,
        avg_ms: 7_200_000,
        sla_pct: 50,
        target_hours: 4,
      },
    };

    const m = buildMetrics(data);

    expect(m.total).toBe(2);
    expect(m.open).toBe(1);
    expect(m.closed).toBe(1);
    expect(m.resolvedCount).toBe(1);
    expect(m.withinSlaCount).toBe(1);
    expect(m.breachedCount).toBe(1);
    expect(m.avgResolutionMs).toBe(7_200_000);
    expect(m.slaPct).toBe(50);
    expect(m.targetHours).toBe(4);
    // slices are always the two status buckets
    expect(m.slices.map((s) => s.key)).toEqual(["open", "closed"]);
    // newest (id 2) first
    expect(m.activity[0].id).toBe(2);
    expect(m.activity[0].breached).toBe(true);
    expect(m.activity[0].code).toBe("#2"); // no ticket_number
    expect(m.activity[1].createdBy).toBe("Alice");
    expect(m.activity[1].closedBy).toBe("Bob");
  });

  it("falls back to sensible defaults when summary is null", () => {
    const data: DashboardData = {
      tickets: [{ id: 1, sla_status: "pending" } as any],
      summary: null,
    };

    const m = buildMetrics(data);

    expect(m.total).toBe(1); // falls back to tickets.length
    expect(m.open).toBe(0);
    expect(m.closed).toBe(0);
    expect(m.targetHours).toBe(4); // default target
    expect(m.slaPct).toBeNull();
    expect(m.activity[0].pending).toBe(true);
    expect(m.activity[0].subject).toBe("Tiket #1"); // default subject
  });

  it("meneruskan duration_manual per baris, bawaan false", () => {
    const m = buildMetrics({
      tickets: [
        { id: 1, created_at: "2026-02-02 10:00:00", duration_ms: 12_600_000, duration_manual: true } as any,
        { id: 2, created_at: "2026-02-01 10:00:00", duration_manual: false } as any,
        { id: 3, created_at: "2026-01-01 10:00:00" } as any,
      ],
      summary: null,
    });

    expect(m.activity.map((r) => r.durationManual)).toEqual([true, false, false]);
  });

  it("tolerates missing tickets array", () => {
    const m = buildMetrics({ tickets: undefined as any, summary: null });
    expect(m.total).toBe(0);
    expect(m.activity).toEqual([]);
  });
});

describe("lib/dashboard formatters", () => {
  it("formatHours renders minutes under an hour and hours otherwise", () => {
    expect(formatHours(null)).toBe("—");
    expect(formatHours(45 * 60_000)).toBe("45 mnt");
    expect(formatHours(2.4 * 3_600_000)).toBe("2.4 jam");
  });

  it("formatDurationShort renders minutes, whole hours, and h+m", () => {
    expect(formatDurationShort(null)).toBe("—");
    expect(formatDurationShort(22 * 60_000)).toBe("22 mnt");
    expect(formatDurationShort(2 * 3_600_000)).toBe("2 jam");
    expect(formatDurationShort(78 * 60_000)).toBe("1j 18m");
  });

  it("formatClock returns dash for null and DD/MM/YYYY HH.MM otherwise", () => {
    expect(formatClock(null)).toBe("—");
    expect(formatClock("not-a-date")).toBe("—");
    expect(formatClock("2026-06-10 14:09:00")).toMatch(/^\d{2}\/\d{2}\/\d{4} \d{2}\.\d{2}$/);
  });

  it("STATUS_META exposes labels/colors for each status", () => {
    expect(STATUS_META.open.label).toBe("Open");
    expect(STATUS_META.closed.color).toBe("#ef4444");
  });
});
