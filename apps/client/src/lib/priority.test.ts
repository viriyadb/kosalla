import { describe, expect, it } from "vitest";
import { PRIORITY_CLS, priorityLabel } from "./priority";

describe("priorityLabel (revisi T1)", () => {
  it("maps known values to Indonesian", () => {
    expect(priorityLabel("high")).toBe("Tinggi");
    expect(priorityLabel("HIGH")).toBe("Tinggi");
    expect(priorityLabel("low")).toBe("Rendah");
    expect(priorityLabel("normal")).toBe("Normal");
    expect(priorityLabel("medium")).toBe("Sedang");
    expect(priorityLabel("urgent")).toBe("Mendesak");
  });

  it("handles empty and unknown values", () => {
    expect(priorityLabel(null)).toBe("-");
    expect(priorityLabel(undefined)).toBe("-");
    expect(priorityLabel("  ")).toBe("-");
    expect(priorityLabel("critical")).toBe("Critical");
  });

  it("has a pill class per level", () => {
    expect(PRIORITY_CLS.high).toContain("rose");
    expect(PRIORITY_CLS.low).toContain("slate");
  });
});
