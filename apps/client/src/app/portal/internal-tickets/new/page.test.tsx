import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, within } from "@testing-library/react";

const options = vi.fn();
const create = vi.fn();
const push = vi.fn();
vi.mock("@/lib/internal-tickets", async (orig) => ({
  ...(await orig<typeof import("@/lib/internal-tickets")>()),
  getInternalOptions: () => options(),
  createInternalTicket: (...a: unknown[]) => create(...a),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/hooks/useUploadQueue", () => ({
  useUploadQueue: () => ({ ready: true, pending: 0, uploadIds: [], hold: vi.fn(), markMissing: vi.fn() }),
}));
vi.mock("@/components/portal/AttachmentPicker", () => ({ default: () => null }));

import NewInternalTicketPage from "./page";

describe("Tiket Internal: buat", () => {
  beforeEach(() => {
    options.mockReset();
    create.mockReset().mockResolvedValue({ id: 5, ticket_number: "INT-20261217-0001" });
    push.mockReset();
  });
  afterEach(cleanup);

  it("satu judul h1 baku dan remah roti ke daftar tiket internal", async () => {
    options.mockResolvedValue({ target_team: { id: 9, name: "RND" }, products: [] });
    render(<NewInternalTicketPage />);
    await screen.findByText("RND");
    const h1 = screen.getAllByRole("heading", { level: 1 });
    expect(h1.map((h) => h.textContent)).toEqual(["Buat tiket internal"]);
    expect(h1[0].className).toContain("sm:text-[40px]");
    const nav = screen.getByRole("navigation", { name: "Remah roti" });
    expect(within(nav).getByRole("link", { name: "Tiket Internal" }).getAttribute("href")).toBe("/portal/internal-tickets");
  });

  it("tim tujuan belum diatur: tombol kirim nonaktif + keterangan", async () => {
    options.mockResolvedValue({ target_team: null, products: [] });
    render(<NewInternalTicketPage />);

    expect(await screen.findByText("Tim tujuan tiket internal belum diatur Admin.")).toBeTruthy();
    expect((screen.getByRole("button", { name: /Kirim ke/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("mengirim tiket ke tim tujuan dengan produk Viriya", async () => {
    options.mockResolvedValue({ target_team: { id: 9, name: "RND" }, products: [{ id: 7, name: "SATI" }] });
    render(<NewInternalTicketPage />);

    // Nama tim ditampilkan apa adanya (tanpa awalan "Tim" tambahan).
    expect(await screen.findByText("RND")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Produk Viriya/), { target: { value: "7" } });
    fireEvent.change(screen.getByLabelText(/Judul/), { target: { value: "Ekspor gagal" } });
    fireEvent.change(screen.getByLabelText(/Deskripsi/), { target: { value: "Langkah 1\nLangkah 2" } });
    fireEvent.click(screen.getByRole("button", { name: "Kirim ke RND" }));

    await waitFor(() => expect(create).toHaveBeenCalledWith({
      master_product_id: 7, subject: "Ekspor gagal", description_html: "<p>Langkah 1<br>Langkah 2</p>",
      priority: "normal", upload_ids: [],
    }));
    expect(push).toHaveBeenCalledWith("/portal/tickets/5");
  });
});
