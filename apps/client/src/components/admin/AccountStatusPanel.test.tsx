import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";

vi.mock("@/lib/users", () => ({ deactivateUser: vi.fn(), activateUser: vi.fn() }));

import { activateUser, deactivateUser } from "@/lib/users";
import AccountStatusPanel from "./AccountStatusPanel";

const deact = vi.mocked(deactivateUser);
const act = vi.mocked(activateUser);

beforeEach(() => {
  deact.mockReset();
  act.mockReset();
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
});
