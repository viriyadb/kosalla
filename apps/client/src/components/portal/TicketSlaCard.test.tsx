import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";

vi.mock("@/lib/sla", async (orig) => ({ ...(await orig<typeof import("@/lib/sla")>()), getTicketSla: vi.fn() }));

import { getTicketSla } from "@/lib/sla";
import TicketSlaCard from "./TicketSlaCard";

const mocked = vi.mocked(getTicketSla);

beforeEach(() => {
  mocked.mockReset();
});
afterEach(() => cleanup());

describe("TicketSlaCard", () => {
  it("lists turns with their result and the targets", async () => {
    mocked.mockResolvedValue({
      targets: { viriya: "4 jam kerja", customer: "3 hari kerja" },
      turns: [
        { side: "viriya", start: "2026-11-23T02:10:00Z", end: "2026-11-23T02:25:00Z", running: false, minutes: 15, target_minutes: 240, status: "on_time" },
        { side: "work", start: "2026-11-23T02:25:00Z", end: "2026-11-23T06:40:00Z", running: false, minutes: 255, target_minutes: null, status: "not_scored" },
        { side: "customer", start: "2026-11-24T03:05:00Z", end: null, running: true, minutes: 2680, target_minutes: 1620, status: "late" },
      ],
    });

    render(<TicketSlaCard ticketId={7} refreshKey={0} />);

    await waitFor(() => expect(screen.getByText("Tepat waktu")).toBeTruthy());
    expect(screen.getByText("Tidak dinilai")).toBeTruthy();
    expect(screen.getByText("Lewat target (berjalan)")).toBeTruthy();
    expect(screen.getByText(/SLA Viriya 4 jam kerja · SLA customer 3 hari kerja/)).toBeTruthy();
    expect(mocked).toHaveBeenCalledWith(7);
  });

  it("stays quiet when the request fails", async () => {
    mocked.mockRejectedValue(new Error("Forbidden"));
    const { container } = render(<TicketSlaCard ticketId={7} refreshKey={0} />);
    await waitFor(() => expect(mocked).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });
});
