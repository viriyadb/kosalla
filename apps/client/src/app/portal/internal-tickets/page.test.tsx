import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const list = vi.fn();
vi.mock("@/lib/internal-tickets", async (orig) => ({
  ...(await orig<typeof import("@/lib/internal-tickets")>()),
  getInternalOptions: vi.fn().mockResolvedValue({ target_team: { id: 9, name: "RND" }, products: [] }),
  listInternalTickets: (...a: unknown[]) => list(...a),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import InternalTicketsPage from "./page";

describe("Tiket Internal: daftar", () => {
  beforeEach(() => list.mockReset().mockResolvedValue([
    { id: 1, ticket_number: "INT-20261217-0003", subject: "Ekspor Excel SATI gagal", product_name: "SATI",
      assignee_name: "Rafi RND", reporter_name: "Dimas", status: "open", priority: "high", updated_at: "2026-12-17T02:12:00Z" },
  ]));

  it("menampilkan tiket saya lalu tab divisi", async () => {
    render(<InternalTicketsPage />);

    expect(await screen.findByText("Ekspor Excel SATI gagal")).toBeTruthy();
    expect(list).toHaveBeenCalledWith("mine");
    expect(screen.getByText("INT-20261217-0003")).toBeTruthy();
    expect(screen.getByText("Rafi RND")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Semua tiket internal divisi saya" }));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith("division"));
  });

  it("tombol buat memakai nama tim tujuan", async () => {
    render(<InternalTicketsPage />);
    expect(await screen.findByRole("link", { name: /Buat tiket ke RND/ })).toBeTruthy();
  });
});
