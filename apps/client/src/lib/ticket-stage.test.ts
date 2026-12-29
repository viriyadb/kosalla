import { describe, it, expect } from "vitest";
import { ticketStage, STAGE_LABEL } from "./ticket-stage";

describe("ticketStage", () => {
  it("selesai bila ditutup atau closed_at terisi", () => {
    expect(ticketStage({ status: "closed" })).toBe("selesai");
    expect(ticketStage({ status: "Close" })).toBe("selesai");
    expect(ticketStage({ status: "resolved" })).toBe("selesai");
    expect(ticketStage({ status: "open", closed_at: "2026-12-01T00:00:00Z" })).toBe("selesai");
  });

  it("dikerjakan bila ada PIC atau balasan Viriya", () => {
    expect(ticketStage({ status: "open", assigned_to: 5 })).toBe("dikerjakan");
    expect(ticketStage({ status: "open", has_staff_reply: true })).toBe("dikerjakan");
  });

  it("diterima selain itu", () => {
    expect(ticketStage({ status: "open" })).toBe("diterima");
    expect(ticketStage({ status: "open", assigned_to: null, has_staff_reply: false })).toBe("diterima");
  });

  it("label tahap", () => {
    expect(STAGE_LABEL).toEqual({ diterima: "Diterima", dikerjakan: "Dikerjakan", selesai: "Selesai" });
  });
});
