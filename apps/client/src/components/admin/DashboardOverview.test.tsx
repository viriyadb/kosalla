import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const fetchOrgTickets = vi.hoisted(() => vi.fn());
vi.mock("@/lib/dashboard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/dashboard")>()),
  fetchOrgTickets,
}));
vi.mock("@/lib/organizations", () => ({ getOrganizations: vi.fn().mockResolvedValue([{ id: 1, name: "PT Arta" }]) }));
vi.mock("./StatusDonut", () => ({ StatusDonut: () => null }));
vi.mock("@/components/admin/ResolutionTimeCard", () => ({ default: () => null }));

import { DashboardOverview } from "./DashboardOverview";

beforeEach(() => localStorage.clear());
afterEach(() => cleanup());

describe("DashboardOverview", () => {
  it("menulis 'diisi manual' di sel durasi hanya untuk tiket yang memakai jam pengerjaan", async () => {
    fetchOrgTickets.mockResolvedValue({
      tickets: [
        { id: 1, ticket_number: "TCK-1", subject: "A", created_at: "2026-02-02 10:00:00", duration_ms: 12_600_000, duration_manual: true, sla_status: "within" },
        { id: 2, ticket_number: "TCK-2", subject: "B", created_at: "2026-02-01 10:00:00", duration_ms: 420_000, duration_manual: false, sla_status: "within" },
      ],
      summary: null,
    });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <DashboardOverview />
      </QueryClientProvider>
    );

    const manual = (await screen.findByText("TCK-1")).closest("tr")!;
    const biasa = screen.getByText("TCK-2").closest("tr")!;
    const durasi = within(manual).getAllByRole("cell")[3];
    expect(within(durasi).getByText("3j 30m")).toBeTruthy();
    expect(within(durasi).getByText("diisi manual")).toBeTruthy();
    expect(within(biasa).getByText("7 mnt")).toBeTruthy();
    expect(within(biasa).queryByText("diisi manual")).toBeNull();
  });
});
