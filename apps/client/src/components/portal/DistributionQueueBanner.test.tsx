import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import DistributionQueueBanner from "./DistributionQueueBanner";

afterEach(cleanup);

const oldest = { id: 3, ticket_number: "TCK-3", subject: "Laporan mutasi gudang kosong", priority: "high", waiting_since: "2026-12-10T02:00:00Z" };

describe("DistributionQueueBanner (revisi B6)", () => {
  it("tells the PM how many project tickets wait and links to the distribution page", () => {
    render(<DistributionQueueBanner data={{ count: 2, oldest }} now={new Date("2026-12-10T04:15:00Z")} />);

    expect(screen.getByText("2 tiket proyek menunggu Anda distribusikan")).toBeTruthy();
    expect(screen.getByText(/TCK-3 · Laporan mutasi gudang kosong · prioritas Tinggi · menunggu 2 jam/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Buka Distribusi Tiket" }).getAttribute("href")).toBe("/portal/distribution");
  });

  it("shows nothing when the queue is empty or the user is not a PM", () => {
    const { container, rerender } = render(<DistributionQueueBanner data={{ count: 0, oldest: null }} />);
    expect(container.textContent).toBe("");
    rerender(<DistributionQueueBanner data={null} />);
    expect(container.textContent).toBe("");
  });
});
