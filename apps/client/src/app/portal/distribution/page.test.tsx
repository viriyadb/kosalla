import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@/lib/projects", async (orig) => ({
  ...(await orig<typeof import("@/lib/projects")>()),
  getDistribution: () => Promise.resolve({ waiting: [], done_today: [], project_count: 2 }),
}));
vi.mock("@/components/portal/DistributionBoard", () => ({ default: () => <p>papan antrean</p> }));

import DistributionPage from "./page";

afterEach(cleanup);

it("satu judul h1 baku", async () => {
  render(<DistributionPage />);
  await screen.findByText("papan antrean");
  const h1 = screen.getAllByRole("heading", { level: 1 });
  expect(h1.map((h) => h.textContent)).toEqual(["Distribusi Tiket"]);
  expect(h1[0].className).toContain("sm:text-[40px]");
});
