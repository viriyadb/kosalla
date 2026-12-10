import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import AvailabilityPage from "@/app/portal/availability/page";
import { getAvailability, type AvailabilityTeam } from "@/lib/availability";

vi.mock("@/lib/availability", async (orig) => {
  const real = await orig<typeof import("@/lib/availability")>();
  return { ...real, getAvailability: vi.fn() };
});

afterEach(cleanup);

const team: AvailabilityTeam = {
  id: 1,
  name: "Tim Database",
  members: [
    { user_id: 5, name: "Sari", is_lead: false, active_count: 2, last_assigned_at: null, available: true, status: "Tersedia", unavailable_until: null, unavailable_reason: null, unavailable_note: null },
    { user_id: 6, name: "Dina", is_lead: true, active_count: 1, last_assigned_at: null, available: true, status: "Tersedia", unavailable_until: null, unavailable_reason: null, unavailable_note: null },
  ],
};

describe("Halaman Ketersediaan PIC (revisi T2, T3)", () => {
  it("hides the stat cards for staff who lead no team", async () => {
    vi.mocked(getAvailability).mockResolvedValue([]);
    render(<AvailabilityPage />);

    await waitFor(() => expect(getAvailability).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText("Anggota divisi")).toBeNull());
  });

  it("shows the stat cards in a 2-column grid for a Team Lead", async () => {
    vi.mocked(getAvailability).mockResolvedValue([team]);
    render(<AvailabilityPage />);

    const label = await screen.findByText("Anggota divisi");
    const classes = (label.closest("div.grid")?.className ?? "").split(/\s+/);
    expect(classes).toContain("grid-cols-2");
    expect(classes).toContain("lg:grid-cols-4");
  });
});
