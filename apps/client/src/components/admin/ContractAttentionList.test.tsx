import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor, within } from "@testing-library/react";

vi.mock("@/lib/contracts", async (orig) => ({
  ...(await orig<typeof import("@/lib/contracts")>()),
  getContractAttention: vi.fn(),
  saveContractFollowup: vi.fn(),
}));

import { getContractAttention, saveContractFollowup, type AttentionRow } from "@/lib/contracts";
import ContractAttentionList from "./ContractAttentionList";

const rows: AttentionRow[] = [
  { contract_id: 1, contract_number: "K-1", organization: { id: 1, name: "PT Arta Finance" }, start_date: "2025-12-01", end_date: "2026-11-20", days_left: -11, group: "expired", reminder_days: 90, followup_status: null, followup_label: null, followup_note: null, followup_at: null, followup_by: null },
  { contract_id: 2, contract_number: "K-2", organization: { id: 2, name: "PT Sinar Logistik" }, start_date: "2025-12-20", end_date: "2026-12-20", days_left: 19, group: "soon", reminder_days: 90, followup_status: "waiting_po", followup_label: "Menunggu PO atau dokumen", followup_note: "PO Jumat", followup_at: "2026-11-30T03:00:00Z", followup_by: "Admin Viriya" },
];

beforeEach(() => {
  vi.mocked(getContractAttention).mockReset().mockResolvedValue({ rows, counts: { expired: 1, soon: 1, reminder: 0, total: 2 } });
  vi.mocked(saveContractFollowup).mockReset().mockResolvedValue(undefined);
});
afterEach(() => cleanup());

describe("ContractAttentionList", () => {
  it("groups contracts and shows the follow-up", async () => {
    render(<ContractAttentionList onRenew={() => {}} />);

    await waitFor(() => expect(screen.getByText("PT Arta Finance")).toBeTruthy());
    expect(screen.getByText("Sudah habis (1)")).toBeTruthy();
    expect(screen.getByText("30 hari lagi atau kurang (1)")).toBeTruthy();
    expect(screen.getByText("Habis 11 hari lalu")).toBeTruthy();
    expect(screen.getByText("19 hari lagi")).toBeTruthy();
    expect(screen.getByText(/berakhir 20 Nov 2026/)).toBeTruthy();
    expect(screen.getByText(/Menunggu PO atau dokumen · PO Jumat/)).toBeTruthy();
  });

  it("saves a follow-up note and reloads", async () => {
    render(<ContractAttentionList onRenew={() => {}} />);
    await waitFor(() => expect(screen.getByText("PT Arta Finance")).toBeTruthy());
    const item = screen.getByText("PT Arta Finance").closest("li")!;

    fireEvent.click(within(item).getByRole("button", { name: "Catat tindak lanjut" }));
    fireEvent.change(within(item).getByLabelText("Tindak lanjut"), { target: { value: "contacted" } });
    fireEvent.change(within(item).getByLabelText("Catatan"), { target: { value: "Sudah telepon Pak Rudi" } });
    fireEvent.click(within(item).getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(saveContractFollowup).toHaveBeenCalledWith(1, "contacted", "Sudah telepon Pak Rudi"));
    await waitFor(() => expect(getContractAttention).toHaveBeenCalledTimes(2));
  });

  it("Perpanjang hands the row to the page form", async () => {
    const onRenew = vi.fn();
    render(<ContractAttentionList onRenew={onRenew} />);
    await waitFor(() => expect(screen.getByText("PT Sinar Logistik")).toBeTruthy());

    fireEvent.click(within(screen.getByText("PT Sinar Logistik").closest("li")!).getByRole("button", { name: "Perpanjang" }));

    expect(onRenew).toHaveBeenCalledWith(rows[1]);
  });

  it("semua tombol dan isian setinggi 44 px; Perpanjang bisa dimatikan", async () => {
    render(<ContractAttentionList onRenew={() => {}} renewDisabled />);
    fireEvent.click((await screen.findAllByRole("button", { name: "Catat tindak lanjut" }))[0]);
    for (const button of screen.getAllByRole("button")) expect(button.className).toMatch(/\bmin-h-11\b/);
    for (const label of ["Tindak lanjut", "Catatan"]) expect(screen.getByLabelText(label).className).toMatch(/\bh-11\b/);
    for (const button of screen.getAllByRole("button", { name: "Perpanjang" })) expect((button as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows an empty state", async () => {
    vi.mocked(getContractAttention).mockResolvedValue({ rows: [], counts: { expired: 0, soon: 0, reminder: 0, total: 0 } });
    render(<ContractAttentionList onRenew={() => {}} />);

    expect(await screen.findByText("Tidak ada kontrak yang perlu ditindaklanjuti.")).toBeTruthy();
  });
});
