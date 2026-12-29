import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import { MAX_MINUTES, QUICK_MINUTES, clearWorkHours, saveWorkHours } from "./work-hours";

const mocked = vi.mocked(apiFetch);

beforeEach(() => {
  mocked.mockReset();
});

describe("lib/work-hours", () => {
  it("menyimpan lewat PUT dan mengembalikan isian yang tersimpan", async () => {
    const work = { minutes: 210, date: "2026-12-26", note: "Routing", by_name: "Andi Engineer", at: "2026-12-28T03:00:00Z" };
    mocked.mockResolvedValue({ ok: true, message: "Jam pengerjaan disimpan.", data: { work } });
    const input = { minutes: 210, work_date: "2026-12-26", note: "Routing" };

    expect(await saveWorkHours(7, input)).toEqual(work);
    expect(mocked).toHaveBeenCalledWith("/tickets/7/work-hours", { method: "PUT", body: JSON.stringify(input) });
  });

  it("menghapus lewat DELETE", async () => {
    mocked.mockResolvedValue({ ok: true, message: "Jam pengerjaan dihapus.", data: { work: null } });

    await clearWorkHours(7);
    expect(mocked).toHaveBeenCalledWith("/tickets/7/work-hours", { method: "DELETE" });
  });

  it("pilihan cepat dan batas sama dengan API", () => {
    expect(QUICK_MINUTES).toEqual([30, 60, 120, 180, 240]);
    expect(MAX_MINUTES).toBe(999 * 60 + 59);
  });
});
