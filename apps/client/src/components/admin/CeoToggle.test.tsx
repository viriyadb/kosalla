import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";

vi.mock("@/lib/users", () => ({ updateUser: vi.fn() }));

import { updateUser } from "@/lib/users";
import CeoToggle from "./CeoToggle";

const mocked = vi.mocked(updateUser);

beforeEach(() => {
  mocked.mockReset();
});
afterEach(() => cleanup());

describe("CeoToggle", () => {
  it("asks for confirmation before turning the CEO flag on (revisi B9a)", async () => {
    mocked.mockResolvedValue({ id: 5, is_ceo: true });
    const onSaved = vi.fn();
    render(<CeoToggle user={{ id: 5, name: "Rina PM", is_ceo: false }} onSaved={onSaved} />);

    fireEvent.click(screen.getByRole("checkbox", { name: /CEO/ }));
    expect(screen.getByText("Jadikan Rina PM sebagai CEO?")).toBeTruthy();
    expect(mocked).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Ya, jadikan CEO" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ id: 5, is_ceo: true }));
    expect(mocked).toHaveBeenCalledWith(5, { is_ceo: true });
  });

  it("cancel keeps the old value without saving", () => {
    render(<CeoToggle user={{ id: 5, name: "Bambang", is_ceo: true }} onSaved={() => {}} />);

    fireEvent.click(screen.getByRole("checkbox", { name: /CEO/ }));
    expect(screen.getByText("Cabut peran CEO dari Bambang?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));

    expect(screen.queryByText("Cabut peran CEO dari Bambang?")).toBeNull();
    expect(mocked).not.toHaveBeenCalled();
    expect((screen.getByRole("checkbox", { name: /CEO/ }) as HTMLInputElement).checked).toBe(true);
  });

  it("shows the server error and keeps the old value", async () => {
    mocked.mockRejectedValue(new Error("Masih menjadi PM proyek Gudang. Ganti PM dulu."));
    render(<CeoToggle user={{ id: 5, name: "Rina", is_ceo: false }} onSaved={() => {}} />);

    fireEvent.click(screen.getByRole("checkbox", { name: /CEO/ }));
    fireEvent.click(screen.getByRole("button", { name: "Ya, jadikan CEO" }));

    await waitFor(() => expect(screen.getByText("Masih menjadi PM proyek Gudang. Ganti PM dulu.")).toBeTruthy());
    expect((screen.getByRole("checkbox", { name: /CEO/ }) as HTMLInputElement).checked).toBe(false);
  });

  it("shows who changed the role and when", () => {
    const changer = { id: 1, name: "Admin Uji" };
    const { container, rerender } = render(<CeoToggle user={{ id: 5, is_ceo: true, ceo_changer: changer, ceo_changed_at: "2026-12-10T07:05:00Z" }} onSaved={() => {}} />);
    expect(container.textContent).toContain("Diaktifkan oleh Admin Uji · 10 Des 2026");

    rerender(<CeoToggle user={{ id: 5, is_ceo: false, ceo_changer: changer, ceo_changed_at: "2026-12-10T07:05:00Z" }} onSaved={() => {}} />);
    expect(container.textContent).toContain("Dicabut oleh Admin Uji · 10 Des 2026");
  });
});
