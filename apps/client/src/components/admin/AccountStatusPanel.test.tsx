import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";

vi.mock("@/lib/users", () => ({ deactivateUser: vi.fn(), activateUser: vi.fn(), getOpenTickets: vi.fn() }));

import { activateUser, deactivateUser, getOpenTickets } from "@/lib/users";
import AccountStatusPanel from "./AccountStatusPanel";

const deact = vi.mocked(deactivateUser);
const act = vi.mocked(activateUser);

beforeEach(() => {
  deact.mockReset();
  act.mockReset();
  vi.mocked(getOpenTickets).mockReset().mockResolvedValue({ count: 0, colleagues: [] });
});
afterEach(() => cleanup());

describe("AccountStatusPanel", () => {
  it("requires a reason before deactivating, then reports the saved user", async () => {
    deact.mockResolvedValue({ id: 5, is_active: false } as never);
    const onSaved = vi.fn();
    render(<AccountStatusPanel user={{ id: 5, is_active: true }} onSaved={onSaved} />);

    fireEvent.click(screen.getByRole("button", { name: "Nonaktifkan akun" }));
    const confirm = screen.getByRole("button", { name: "Nonaktifkan" });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(screen.getByLabelText("Alasan"), { target: { value: "Sudah keluar" } });
    fireEvent.click(confirm);

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ id: 5, is_active: false }));
    expect(deact).toHaveBeenCalledWith(5, "Sudah keluar");
  });

  it("shows the server refusal (e.g. tiket aktif masih dipegang)", async () => {
    deact.mockRejectedValue(new Error("Masih memegang 2 tiket aktif. Alihkan dulu lewat Ketersediaan PIC."));
    render(<AccountStatusPanel user={{ id: 5, is_active: true }} onSaved={() => {}} />);

    fireEvent.click(screen.getByRole("button", { name: "Nonaktifkan akun" }));
    fireEvent.change(screen.getByLabelText("Alasan"), { target: { value: "x" } });
    fireEvent.click(screen.getByRole("button", { name: "Nonaktifkan" }));

    await waitFor(() => expect(screen.getByText(/Masih memegang 2 tiket aktif/)).toBeTruthy());
  });

  it("an inactive account shows the reason and can be activated again", async () => {
    act.mockResolvedValue({ id: 5, is_active: true } as never);
    const onSaved = vi.fn();
    render(
      <AccountStatusPanel
        user={{ id: 5, is_active: false, deactivated_at: "2026-11-30T03:00:00Z", deactivation_reason: "Sudah keluar" }}
        onSaved={onSaved}
      />
    );

    expect(screen.getByText(/Sudah keluar/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Aktifkan lagi" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ id: 5, is_active: true }));
    expect(act).toHaveBeenCalledWith(5);
  });

  // --- B7 (revisi pasca-E2E): customer yang masih punya tiket terbuka ---

  it("asks what to do with a customer's open tickets, then moves the reporter", async () => {
    vi.mocked(getOpenTickets).mockResolvedValue({ count: 11, colleagues: [{ id: 8, name: "Budi Santoso", email: "budi@pt.co.id" }] });
    deact.mockResolvedValue({ id: 5, is_active: false } as never);
    render(<AccountStatusPanel user={{ id: 5, is_active: true, master_role_id: 3 }} onSaved={() => {}} />);

    fireEvent.click(screen.getByRole("button", { name: "Nonaktifkan akun" }));
    expect(await screen.findByText("Akun ini masih punya 11 tiket terbuka")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Alasan"), { target: { value: "Keluar" } });
    fireEvent.click(screen.getByLabelText("Pindahkan pelapor ke rekan satu organisasi"));
    fireEvent.change(screen.getByLabelText("Rekan pengganti"), { target: { value: "8" } });
    fireEvent.click(screen.getByRole("button", { name: "Pindahkan & nonaktifkan" }));

    await waitFor(() => expect(deact).toHaveBeenCalledWith(5, "Keluar", { ticket_action: "move", new_reporter_id: 8 }));
  });

  it("can close the open tickets instead", async () => {
    vi.mocked(getOpenTickets).mockResolvedValue({ count: 2, colleagues: [] });
    deact.mockResolvedValue({ id: 5, is_active: false } as never);
    render(<AccountStatusPanel user={{ id: 5, is_active: true, master_role_id: 3 }} onSaved={() => {}} />);

    fireEvent.click(screen.getByRole("button", { name: "Nonaktifkan akun" }));
    await screen.findByText("Akun ini masih punya 2 tiket terbuka");
    fireEvent.change(screen.getByLabelText("Alasan"), { target: { value: "Keluar" } });
    fireEvent.click(screen.getByLabelText("Tutup semua tiketnya dengan catatan"));
    fireEvent.click(screen.getByRole("button", { name: "Tutup & nonaktifkan" }));

    await waitFor(() => expect(deact).toHaveBeenCalledWith(5, "Keluar", { ticket_action: "close" }));
  });

  it("without active colleagues only closing is possible (temuan uji browser)", async () => {
    vi.mocked(getOpenTickets).mockResolvedValue({ count: 13, colleagues: [] });
    render(<AccountStatusPanel user={{ id: 5, is_active: true, master_role_id: 3 }} onSaved={() => {}} />);

    fireEvent.click(screen.getByRole("button", { name: "Nonaktifkan akun" }));
    await screen.findByText("Akun ini masih punya 13 tiket terbuka");

    expect((screen.getByLabelText("Pindahkan pelapor ke rekan satu organisasi") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText("Tutup semua tiketnya dengan catatan") as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText("Tidak ada rekan aktif di organisasi ini, jadi tiketnya hanya bisa ditutup.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tutup & nonaktifkan" })).toBeTruthy();
  });

  it("staff accounts never ask about reported tickets", () => {
    render(<AccountStatusPanel user={{ id: 5, is_active: true, master_role_id: 2 }} onSaved={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Nonaktifkan akun" }));
    expect(getOpenTickets).not.toHaveBeenCalled();
  });
});
