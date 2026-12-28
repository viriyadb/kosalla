import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import { durationHours, getTicketStats, niceScale, openTrendSentence, rangeLabel } from "./ticket-stats";

const mocked = vi.mocked(apiFetch);

beforeEach(() => {
  mocked.mockReset();
});

describe("lib/ticket-stats", () => {
  it("builds the query from filters", async () => {
    mocked.mockResolvedValue({ granularity: "d" });
    await getTicketStats({ range: "d30" });
    expect(mocked).toHaveBeenLastCalledWith("/admin/ticket-stats?range=d30");

    await getTicketStats({ range: "custom", from: "2026-11-01", to: "2026-11-30", organizationId: 5, productId: 0 });
    expect(mocked).toHaveBeenLastCalledWith("/admin/ticket-stats?range=custom&from=2026-11-01&to=2026-11-30&organization_id=5&product_id=0");
  });

  it("explains whether open tickets grew or shrank", () => {
    expect(openTrendSentence(10, 7)).toBe("Yang masuk lebih banyak 3, jadi tiket terbuka bertambah 3.");
    expect(openTrendSentence(4, 9)).toBe("Yang selesai lebih banyak 5, jadi tiket terbuka berkurang 5.");
    expect(openTrendSentence(3, 3)).toBe("Sama banyak, jadi jumlah tiket terbuka tetap.");
  });

  it("formats hours and picks a nice axis", () => {
    expect(durationHours(null)).toBe("–");
    expect(durationHours(5.4)).toBe("5 jam");
    expect(durationHours(23)).toBe("23 jam");
    expect(durationHours(50)).toBe("2 hari 2 jam");
    expect(durationHours(48)).toBe("2 hari");
    expect(niceScale(0)).toEqual({ step: 1, top: 1 });
    expect(niceScale(17)).toEqual({ step: 5, top: 20 });
  });
});

describe("rangeLabel", () => {
  it("writes the range in Indonesian, year once when both dates share it", () => {
    expect(rangeLabel("2026-11-09", "2026-12-08")).toBe("9 Nov – 8 Des 2026");
    expect(rangeLabel("2025-12-01", "2026-11-30")).toBe("1 Des 2025 – 30 Nov 2026");
    expect(rangeLabel("2026-12-08", "2026-12-08")).toBe("8 Des 2026");
  });
});
