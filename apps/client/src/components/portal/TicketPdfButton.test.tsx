import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { TicketPdfButton } from "./TicketPdfButton";
import { downloadPdf, ticketPdfUrl } from "@/lib/ticket-pdf";

vi.mock("@/lib/ticket-pdf", async (orig) => {
  const actual = await orig<typeof import("@/lib/ticket-pdf")>();
  return { ...actual, downloadPdf: vi.fn() };
});

const mocked = vi.mocked(downloadPdf);

beforeEach(() => {
  mocked.mockReset();
});

describe("TicketPdfButton", () => {
  it("downloads without internal notes by default", async () => {
    mocked.mockResolvedValue(undefined);
    render(<TicketPdfButton ticketId={42} ticketNumber="TCK-7-20261121-0012" />);

    expect(screen.queryByText("PDF diberi tanda INTERNAL. Jangan kirim ke customer.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Unduh PDF/ }));

    await waitFor(() => expect(mocked).toHaveBeenCalledTimes(1));
    expect(mocked).toHaveBeenCalledWith(ticketPdfUrl(42, false), "TCK-7-20261121-0012.pdf");
  });

  it("includes internal notes when the box is checked and shows the warning", async () => {
    mocked.mockResolvedValue(undefined);
    render(<TicketPdfButton ticketId={42} ticketNumber="TCK-7-20261121-0012" />);

    fireEvent.click(screen.getByLabelText("Sertakan catatan internal"));
    expect(screen.getByText("PDF diberi tanda INTERNAL. Jangan kirim ke customer.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Unduh PDF/ }));

    await waitFor(() => expect(mocked).toHaveBeenCalledTimes(1));
    expect(mocked).toHaveBeenCalledWith(ticketPdfUrl(42, true), "TCK-7-20261121-0012-internal.pdf");
  });

  it("shows a busy label while preparing and disables the button", async () => {
    let finish: () => void = () => {};
    mocked.mockImplementation(() => new Promise<void>((r) => (finish = r)));
    render(<TicketPdfButton ticketId={1} ticketNumber="T-1" />);

    fireEvent.click(screen.getByRole("button", { name: /Unduh PDF/ }));

    const busy = await screen.findByRole("button", { name: /Menyiapkan/ });
    expect((busy as HTMLButtonElement).disabled).toBe(true);
    finish();
    await screen.findByRole("button", { name: /Unduh PDF/ });
  });

  it("shows the error message when the download fails", async () => {
    mocked.mockRejectedValue(new Error("Anda tidak punya akses ke tiket ini."));
    render(<TicketPdfButton ticketId={1} ticketNumber="T-1" />);

    fireEvent.click(screen.getByRole("button", { name: /Unduh PDF/ }));

    expect((await screen.findByRole("alert")).textContent).toBe("Anda tidak punya akses ke tiket ini.");
  });
});
