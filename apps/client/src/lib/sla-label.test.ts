import { describe, it, expect } from "vitest";
import { slaLabel } from "./sla-label";

describe("slaLabel", () => {
  it("lewat SLA giliran Viriya", () => {
    expect(slaLabel({ side: "viriya", minutes_left: -35, late: true })).toEqual({ text: "Lewat 35 mnt", tone: "late" });
    expect(slaLabel({ side: "viriya", minutes_left: -125, late: true })).toEqual({ text: "Lewat 2j 05m", tone: "late" });
    // ≥ 1 hari: dalam hari, bukan "193j 29m".
    expect(slaLabel({ side: "viriya", minutes_left: -(193 * 60 + 29), late: true })).toEqual({ text: "Lewat 8 hari", tone: "late" });
    expect(slaLabel({ side: "viriya", minutes_left: -(24 * 60), late: true })).toEqual({ text: "Lewat 1 hari", tone: "late" });
  });
  it("sisa waktu giliran Viriya", () => {
    expect(slaLabel({ side: "viriya", minutes_left: 12, late: false })).toEqual({ text: "12 mnt lagi", tone: "soon" });
    expect(slaLabel({ side: "viriya", minutes_left: 185, late: false })).toEqual({ text: "3j 05m lagi", tone: "muted" });
  });
  it("giliran customer, dikerjakan, tanpa SLA", () => {
    expect(slaLabel({ side: "customer", minutes_left: 900, late: false })).toEqual({ text: "Giliran customer", tone: "muted" });
    expect(slaLabel({ side: "work", minutes_left: null, late: false })).toEqual({ text: "Dikerjakan Viriya", tone: "work" });
    expect(slaLabel(null)).toEqual({ text: "Tanpa SLA", tone: "muted" });
  });
});
