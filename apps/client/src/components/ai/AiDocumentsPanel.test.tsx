import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor, within, act } from "@testing-library/react";

vi.mock("@/lib/ai-documents", async (orig) => ({
  ...(await orig<typeof import("@/lib/ai-documents")>()),
  listAiDocuments: vi.fn(),
  getAiDocumentOptions: vi.fn(),
  uploadAiDocument: vi.fn(),
  replaceAiDocument: vi.fn(),
  retryAiDocument: vi.fn(),
  deleteAiDocument: vi.fn(),
}));

import {
  deleteAiDocument,
  getAiDocumentOptions,
  listAiDocuments,
  retryAiDocument,
  uploadAiDocument,
  type AiDocRow,
} from "@/lib/ai-documents";
import AiDocumentsPanel from "./AiDocumentsPanel";

const list = vi.mocked(listAiDocuments);
const options = vi.mocked(getAiDocumentOptions);
const upload = vi.mocked(uploadAiDocument);
const retry = vi.mocked(retryAiDocument);
const del = vi.mocked(deleteAiDocument);

const row = (over: Partial<AiDocRow>): AiDocRow => ({
  id: 1,
  name: "Panduan Router.pdf",
  product: { id: 7, name: "Router X" },
  organization: null,
  audience: "staff",
  version: 1,
  active_version: 1,
  status: "ready",
  pages: 12,
  error: null,
  size: 1000,
  uploaded_by: "Admin Uji",
  updated_at: "2026-12-16T03:00:00Z",
  can_manage: true,
  ...over,
});

const rows: AiDocRow[] = [
  row({ id: 1 }),
  row({ id: 2, name: "BAST.pdf", status: "processing", pages: null, organization: { id: 5, name: "PT Uji" } }),
  row({ id: 3, name: "Scan.jpg", status: "failed", pages: null, audience: "customer", error: "Dokumen tidak bisa dibaca. Coba Ulangi atau unggah ulang." }),
];

beforeEach(() => {
  list.mockReset().mockResolvedValue({ data: rows, can_manage: true });
  options.mockReset().mockResolvedValue({ products: [{ id: 7, name: "Router X" }], organizations: [{ id: 5, name: "PT Uji" }] });
  upload.mockReset().mockResolvedValue(row({ id: 9 }));
  retry.mockReset().mockResolvedValue(row({ id: 3 }));
  del.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const rowOf = async (name: string) => (await screen.findByText(name)).closest("tr")!;

describe("AiDocumentsPanel", () => {
  it("satu judul h1 baku", async () => {
    render(<AiDocumentsPanel />);
    await screen.findByText("BAST.pdf");
    const h1 = screen.getAllByRole("heading", { level: 1 });
    expect(h1.map((h) => h.textContent)).toEqual(["Dokumen AI"]);
    expect(h1[0].className).toContain("sm:text-[40px]");
  });

  it("shows rows with status labels and audience labels", async () => {
    list.mockResolvedValue({ data: [rows[0], rows[2]], can_manage: true });
    render(<AiDocumentsPanel />);

    const ready = await rowOf("Panduan Router.pdf");
    expect(within(ready).getByText("Siap (12 hlm)")).toBeTruthy();
    expect(within(ready).getByText("Hanya untuk staf")).toBeTruthy();
    expect(within(ready).getByText("Semua")).toBeTruthy();

    const failed = await rowOf("Scan.jpg");
    expect(within(failed).getByText("Gagal dibaca")).toBeTruthy();
    expect(within(failed).getByText("Dokumen tidak bisa dibaca. Coba Ulangi atau unggah ulang.")).toBeTruthy();
    expect(within(failed).getByText("Boleh dipakai untuk jawaban customer")).toBeTruthy();
  });

  it("engineer without manage rights sees no upload or row actions", async () => {
    list.mockResolvedValue({ data: [row({ can_manage: false })], can_manage: false });
    render(<AiDocumentsPanel />);

    await rowOf("Panduan Router.pdf");
    expect(screen.queryByRole("button", { name: "Unggah dokumen" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Hapus/ })).toBeNull();
    expect(screen.getByText("Anda hanya dapat melihat dokumen tim Anda.")).toBeTruthy();
  });

  it("upload form defaults to staff-only and sends FormData", async () => {
    list.mockResolvedValue({ data: [rows[0]], can_manage: true });
    render(<AiDocumentsPanel />);

    fireEvent.click(await screen.findByRole("button", { name: "Unggah dokumen" }));
    const product = await screen.findByLabelText("Produk");
    await waitFor(() => expect(within(product).getByRole("option", { name: "Router X" })).toBeTruthy());
    fireEvent.change(product, { target: { value: "7" } });
    expect((screen.getByLabelText("Hanya untuk staf") as HTMLInputElement).checked).toBe(true);
    const file = new File(["isi"], "manual.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByLabelText("File dokumen"), { target: { files: [file] } });
    fireEvent.click(screen.getByRole("button", { name: "Unggah" }));

    await waitFor(() => expect(upload).toHaveBeenCalledTimes(1));
    const fd = upload.mock.calls[0][0];
    expect(fd.get("audience")).toBe("staff");
    expect(fd.get("master_product_id")).toBe("7");
    expect(fd.get("organization_id")).toBeNull();
    expect((fd.get("file") as File).name).toBe("manual.pdf");
  });

  it("rejects files over 50 MB client side", async () => {
    list.mockResolvedValue({ data: [rows[0]], can_manage: true });
    render(<AiDocumentsPanel />);

    fireEvent.click(await screen.findByRole("button", { name: "Unggah dokumen" }));
    const product = await screen.findByLabelText("Produk");
    await waitFor(() => expect(within(product).getByRole("option", { name: "Router X" })).toBeTruthy());
    fireEvent.change(product, { target: { value: "7" } });
    const big = new File(["x"], "besar.pdf", { type: "application/pdf" });
    Object.defineProperty(big, "size", { value: 50 * 1024 * 1024 + 1 });
    fireEvent.change(screen.getByLabelText("File dokumen"), { target: { files: [big] } });
    fireEvent.click(screen.getByRole("button", { name: "Unggah" }));

    expect(await screen.findByText("Ukuran file maksimal 50 MB.")).toBeTruthy();
    expect(upload).not.toHaveBeenCalled();
  });

  it("choosing a file clears the previous error", async () => {
    list.mockResolvedValue({ data: [rows[0]], can_manage: true });
    render(<AiDocumentsPanel />);

    fireEvent.click(await screen.findByRole("button", { name: "Unggah dokumen" }));
    const product = await screen.findByLabelText("Produk");
    await waitFor(() => expect(within(product).getByRole("option", { name: "Router X" })).toBeTruthy());
    fireEvent.change(product, { target: { value: "7" } });
    fireEvent.click(screen.getByRole("button", { name: "Unggah" }));
    expect(await screen.findByText("Pilih file dokumen.")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("File dokumen"), { target: { files: [new File(["x"], "a.pdf", { type: "application/pdf" })] } });

    expect(screen.queryByText("Pilih file dokumen.")).toBeNull();
  });

  it("retry button only on failed rows and calls retryAiDocument", async () => {
    list.mockResolvedValue({ data: [rows[0], rows[2]], can_manage: true });
    render(<AiDocumentsPanel />);

    const ready = await rowOf("Panduan Router.pdf");
    expect(within(ready).queryByRole("button", { name: "Ulangi" })).toBeNull();
    fireEvent.click(within(await rowOf("Scan.jpg")).getByRole("button", { name: "Ulangi" }));

    await waitFor(() => expect(retry).toHaveBeenCalledWith(3));
  });

  it("delete asks for in-page confirmation then calls deleteAiDocument", async () => {
    list.mockResolvedValue({ data: [rows[0]], can_manage: true });
    render(<AiDocumentsPanel />);

    fireEvent.click(within(await rowOf("Panduan Router.pdf")).getByRole("button", { name: "Hapus" }));
    expect(del).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Ya, hapus" }));

    await waitFor(() => expect(del).toHaveBeenCalledWith(1));
  });

  it("shows the error without a stuck loading text when the list is forbidden", async () => {
    list.mockRejectedValue(new Error("Anda tidak punya akses untuk tindakan ini."));
    render(<AiDocumentsPanel />);

    expect(await screen.findByText("Anda tidak punya akses untuk tindakan ini.")).toBeTruthy();
    expect(screen.queryByText("Memuat dokumen…")).toBeNull();
  });

  it("polls while a row is processing", async () => {
    vi.useFakeTimers();
    list.mockResolvedValue({ data: [rows[1]], can_manage: true });
    render(<AiDocumentsPanel />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(list).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(list).toHaveBeenCalledTimes(2);
  });
});
