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
      assignee_name: "Rafi RND", reporter_name: "Dimas", reporter_team: "Sol&Dev", status: "open", priority: "high", updated_at: "2026-12-17T02:12:00Z" },
    { id: 2, ticket_number: "INT-20261217-0004", subject: "Login SATI lambat", product_name: "SATI",
      assignee_name: null, reporter_name: "Sari", reporter_team: null, status: "closed", priority: "normal", updated_at: "2026-12-17T03:00:00Z" },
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

  it("anggota tim tujuan membuka tab 'Ditugaskan ke saya' lebih dulu", async () => {
    const { getInternalOptions } = await import("@/lib/internal-tickets");
    vi.mocked(getInternalOptions).mockResolvedValueOnce({ target_team: { id: 9, name: "RND" }, products: [], is_target_member: true });
    render(<InternalTicketsPage />);

    await waitFor(() => expect(list).toHaveBeenLastCalledWith("assigned"));
    expect(screen.getByRole("button", { name: "Ditugaskan ke saya" })).toBeTruthy();
  });

  it("bukan anggota tim tujuan: tab 'Ditugaskan ke saya' tidak ada", async () => {
    render(<InternalTicketsPage />);
    await screen.findByText("Ekspor Excel SATI gagal");
    expect(screen.queryByRole("button", { name: "Ditugaskan ke saya" })).toBeNull();
  });

  it("tombol buat memakai nama tim tujuan", async () => {
    render(<InternalTicketsPage />);
    expect(await screen.findByRole("link", { name: /Buat tiket ke RND/ })).toBeTruthy();
  });
  it("baris memakai jalur status ungu, tanda pelapor + divisi, dan ringkasan", async () => {
    render(<InternalTicketsPage />);
    await screen.findByText("Ekspor Excel SATI gagal");

    expect(screen.getByRole("heading", { name: "Tiket Internal" })).toBeTruthy();
    const tracks = screen.getAllByRole("img", { name: /^Status:/ });
    expect(tracks.map((t) => t.getAttribute("aria-label"))).toEqual(["Status: Dikerjakan", "Status: Selesai"]);
    expect(tracks.every((t) => t.getAttribute("data-tone") === "violet")).toBe(true);
    expect(screen.getByText("Pelapor · Sol&Dev")).toBeTruthy();
    expect(screen.getByText("Pelapor")).toBeTruthy();
    expect(screen.getAllByRole("link", { name: "Detail tiket" })[0].getAttribute("href")).toBe("/portal/tickets/1");
    expect(screen.getByText("2 tiket · 1 dikerjakan · 1 selesai")).toBeTruthy();
  });
});
