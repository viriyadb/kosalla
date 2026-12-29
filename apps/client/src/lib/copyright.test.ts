import { describe, expect, it } from "vitest";
import { copyrightLine } from "./copyright";

describe("copyrightLine (revisi T10)", () => {
  it("uses the current year", () => {
    expect(copyrightLine("Viriya", new Date("2027-01-02T00:00:00Z"))).toBe("© 2027 Viriya");
    expect(copyrightLine("Kosalla", new Date("2026-12-10T10:00:00Z"))).toBe("© 2026 Kosalla");
  });
});
