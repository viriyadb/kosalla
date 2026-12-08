import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";

vi.mock("@/lib/sla", async (orig) => ({ ...(await orig<typeof import("@/lib/sla")>()), saveSlaSettings: vi.fn() }));

import { saveSlaSettings, type SlaSettings } from "@/lib/sla";
import SlaSettingsForm from "./SlaSettingsForm";

const save = vi.mocked(saveSlaSettings);
const base: SlaSettings = { viriya_value: 4, viriya_unit: "jam", customer_value: 3, customer_unit: "hari", business_hours: true, updated_at: null, can_edit: true };

beforeEach(() => {
  save.mockReset();
});
afterEach(() => cleanup());

describe("SlaSettingsForm", () => {
  it("saves the edited targets", async () => {
    save.mockResolvedValue({ ...base, viriya_value: 2, business_hours: false });
    const onSaved = vi.fn();
    render(<SlaSettingsForm value={base} onSaved={onSaved} />);

    fireEvent.change(screen.getByLabelText("Target SLA Viriya"), { target: { value: "2" } });
    fireEvent.click(screen.getByLabelText("24 jam"));
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(save).toHaveBeenCalledWith({ viriya_value: 2, viriya_unit: "jam", customer_value: 3, customer_unit: "hari", business_hours: false });
  });

  it("is read-only for the CEO", () => {
    render(<SlaSettingsForm value={{ ...base, can_edit: false }} onSaved={() => {}} />);

    expect((screen.getByLabelText("Target SLA Viriya") as HTMLInputElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
    expect(screen.getByText("Hanya Admin Viriya yang bisa mengubah target.")).toBeTruthy();
  });

  it("shows the server validation message", async () => {
    save.mockRejectedValue(new Error("Target minimal 1."));
    render(<SlaSettingsForm value={base} onSaved={() => {}} />);

    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(screen.getByText("Target minimal 1.")).toBeTruthy());
  });
});
