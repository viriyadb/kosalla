import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";

vi.mock("@/lib/ticket-ai", async (orig) => ({
  ...(await orig<typeof import("@/lib/ticket-ai")>()),
  createTicketDraft: vi.fn(),
}));

import { createTicketDraft } from "@/lib/ticket-ai";
import TicketAiDraft from "./TicketAiDraft";

const create = vi.mocked(createTicketDraft);

beforeEach(() => {
  create.mockReset().mockResolvedValue({
    content: "Selamat siang Bapak/Ibu,\n\nSilakan jalankan <script>.",
    sources: [{ type: "document", title: "sop.pdf", page: 2 }],
  });
});
afterEach(() => cleanup());

describe("TicketAiDraft", () => {
  it("shows draft with label and sources after click", async () => {
    render(<TicketAiDraft ticketId={5} onUse={() => {}} />);

    fireEvent.click(screen.getByRole("button", { name: "✦ Buat draf AI" }));

    expect(await screen.findByText("Draf AI · belum terkirim")).toBeTruthy();
    expect(screen.getByText(/Silakan jalankan <script>\./)).toBeTruthy();
    expect(screen.getByText("Sumber: sop.pdf hlm. 2")).toBeTruthy();
    expect(create).toHaveBeenCalledWith(5);
  });

  it("pakai draf converts text to escaped paragraphs and calls onUse", async () => {
    const onUse = vi.fn();
    render(<TicketAiDraft ticketId={5} onUse={onUse} />);
    fireEvent.click(screen.getByRole("button", { name: "✦ Buat draf AI" }));

    fireEvent.click(await screen.findByRole("button", { name: "Pakai draf" }));

    expect(onUse).toHaveBeenCalledWith("<p>Selamat siang Bapak/Ibu,</p><p>Silakan jalankan &lt;script&gt;.</p>");
    expect(screen.queryByText("Draf AI · belum terkirim")).toBeNull();
  });

  it("buang hides the draft without calling onUse", async () => {
    const onUse = vi.fn();
    const onDiscard = vi.fn();
    render(<TicketAiDraft ticketId={5} onUse={onUse} onDiscard={onDiscard} />);
    fireEvent.click(screen.getByRole("button", { name: "✦ Buat draf AI" }));

    fireEvent.click(await screen.findByRole("button", { name: "Buang" }));

    expect(onUse).not.toHaveBeenCalled();
    expect(onDiscard).toHaveBeenCalled();
    expect(screen.queryByText("Draf AI · belum terkirim")).toBeNull();
  });

  it("shows friendly error and allows retry", async () => {
    create.mockRejectedValueOnce(new Error("Asisten sedang tidak tersedia, coba lagi nanti."));
    render(<TicketAiDraft ticketId={5} onUse={() => {}} />);

    fireEvent.click(screen.getByRole("button", { name: "✦ Buat draf AI" }));
    expect(await screen.findByText("Asisten sedang tidak tersedia, coba lagi nanti.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "✦ Buat draf AI" }));
    await waitFor(() => expect(screen.getByText("Draf AI · belum terkirim")).toBeTruthy());
  });
});
