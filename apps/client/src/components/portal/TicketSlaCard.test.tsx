import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, waitFor, within } from "@testing-library/react";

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
    expect(screen.getByText("Tidak dinilai").className).toContain("text-[var(--k-muted)]");
    expect(screen.getByText("Lewat target (berjalan)")).toBeTruthy();
    expect(screen.getByText(/SLA Viriya 4 jam kerja · SLA customer 3 hari kerja/)).toBeTruthy();
    expect(mocked).toHaveBeenCalledWith(7);
  });

  it("jam pengerjaan menggantikan giliran asli tiket tertutup", async () => {
    mocked.mockResolvedValue({
      targets: { viriya: "4 jam kerja", customer: "3 hari kerja" },
      target_minutes: { viriya: 240, customer: 1620 },
      turns: [
        { side: "viriya", manual: true, start: "2026-12-28T02:07:00Z", end: "2026-12-28T02:07:00Z", running: false, minutes: 210, target_minutes: 240, status: "on_time" },
        { side: "viriya", replaced: true, start: "2026-12-28T02:00:00Z", end: "2026-12-28T02:07:00Z", running: false, minutes: 7, target_minutes: 240, status: "not_scored" },
      ],
    });
    const work = { minutes: 210, date: "2026-12-26", note: null, by_name: "Andi Engineer", at: "2026-12-28T02:05:00Z" };

    const { rerender } = render(<TicketSlaCard ticketId={7} refreshKey={0} work={work} />);

    const [manual, original] = await screen.findAllByRole("listitem");
    expect(within(manual).getByText("Jam pengerjaan")).toBeTruthy();
    expect(within(manual).getByText("Sab, 26 Des · 3 jam 30 menit · diisi Andi Engineer")).toBeTruthy();
    expect(within(manual).getByText("Tepat waktu")).toBeTruthy();
    expect(manual.textContent).not.toContain("09.07");
    expect(within(original).getByText("Menunggu Viriya")).toBeTruthy();
    expect(within(original).getByText("Tidak dinilai, digantikan jam pengerjaan")).toBeTruthy();

    rerender(<TicketSlaCard ticketId={7} refreshKey={0} work={{ ...work, date: null, by_name: null }} />);
    expect(within(screen.getAllByRole("listitem")[0]).getByText("3 jam 30 menit")).toBeTruthy();
  });

  it("stays quiet when the request fails", async () => {
    mocked.mockRejectedValue(new Error("Forbidden"));
    const { container } = render(<TicketSlaCard ticketId={7} refreshKey={0} />);
    await waitFor(() => expect(mocked).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });
});
