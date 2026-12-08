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
  it("turns the CEO flag on and reports the saved user", async () => {
    mocked.mockResolvedValue({ id: 5, is_ceo: true });
    const onSaved = vi.fn();
    render(<CeoToggle user={{ id: 5, is_ceo: false }} onSaved={onSaved} />);

    const box = screen.getByRole("checkbox", { name: /CEO/ });
    expect((box as HTMLInputElement).checked).toBe(false);
    fireEvent.click(box);

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ id: 5, is_ceo: true }));
    expect(mocked).toHaveBeenCalledWith(5, { is_ceo: true });
  });

  it("shows the server error and keeps the old value", async () => {
    mocked.mockRejectedValue(new Error("Gagal"));
    render(<CeoToggle user={{ id: 5, is_ceo: true }} onSaved={() => {}} />);

    fireEvent.click(screen.getByRole("checkbox", { name: /CEO/ }));

    await waitFor(() => expect(screen.getByText("Gagal")).toBeTruthy());
    expect((screen.getByRole("checkbox", { name: /CEO/ }) as HTMLInputElement).checked).toBe(true);
  });
});
