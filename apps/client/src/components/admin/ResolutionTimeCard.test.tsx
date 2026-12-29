import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import ResolutionTimeCard from "./ResolutionTimeCard";

afterEach(cleanup);

describe("ResolutionTimeCard (revisi B11)", () => {
  it("names the box without the word SLA and shows the target", () => {
    const { container } = render(<ResolutionTimeCard avgLabel="3 jam 12 mnt" targetHours={4} pct={75} late={2} />);
    const text = container.textContent ?? "";

    expect(text).toContain("Waktu penyelesaian rata-rata (target 4 jam)");
    expect(text).toContain("3 jam 12 mnt");
    expect(text).toContain("75% selesai dalam target");
    expect(text).toContain("2 melebihi target");
    expect(text).not.toMatch(/SLA/);
  });

  it("shows a dash when there is no percentage yet", () => {
    const { container } = render(<ResolutionTimeCard avgLabel="—" targetHours={4} pct={null} late={0} />);
    expect(container.textContent).toContain("— selesai dalam target");
  });
});
