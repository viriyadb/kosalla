import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";

vi.mock("@/lib/sla", async (orig) => ({ ...(await orig<typeof import("@/lib/sla")>()), saveSlaSettings: vi.fn() }));

import { saveSlaSettings, type SlaSettings } from "@/lib/sla";
import SlaSettingsForm from "./SlaSettingsForm";

const save = vi.mocked(saveSlaSettings);
const hours = { work_days: [1, 2, 3, 4, 5], work_start: "08:00", work_end: "17:00", holidays: ["2026-12-25"] };
const base: SlaSettings = {
  viriya_value: 4, viriya_unit: "jam", customer_value: 3, customer_unit: "hari", business_hours: true, ...hours,
  work_hours_label: "Senin–Jumat 08.00–17.00", updated_at: null, can_edit: true,
};

beforeEach(() => {
  save.mockReset();
});
afterEach(() => cleanup());

describe("SlaSettingsForm", () => {
  it("saves the 'Masih kami kerjakan' reminder limit (revisi B3)", async () => {
    save.mockResolvedValue({ ...base, hold_reminder_days: 3 });
    render(<SlaSettingsForm value={{ ...base, hold_reminder_days: 1 }} onSaved={() => {}} />);

    expect(screen.getByText(/Pengingat bila belum ada kabar ke customer setelah/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Hari pengingat"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(save).toHaveBeenCalledWith(expect.objectContaining({ hold_reminder_days: 3 })));
  });

  it("shows who changed the settings last and the recent history (revisi B12)", () => {
    const { container } = render(
      <SlaSettingsForm
        value={{
          ...base,
          updated_at: "2026-12-10T07:05:00Z",
          updated_by_name: "Admin Uji",
          history: [
            { at: "2026-12-10T07:05:00Z", by: "Admin Uji", changes: ["Target Viriya: 4 jam → 8 jam", "Jam kerja: 08.00–17.00 → 09.00–17.00"] },
          ],
        }}
        onSaved={() => {}}
      />
    );

    expect(container.textContent).toContain("Terakhir diubah oleh Admin Uji · 10 Des 2026");
    expect(screen.getByText("Riwayat perubahan")).toBeTruthy();
    expect(container.textContent).toContain("Target Viriya: 4 jam → 8 jam · Jam kerja: 08.00–17.00 → 09.00–17.00");
  });

  it("hides the history block when there is none", () => {
    render(<SlaSettingsForm value={{ ...base, history: [] }} onSaved={() => {}} />);
    expect(screen.queryByText("Riwayat perubahan")).toBeNull();
  });

  it("saves the edited targets", async () => {
    save.mockResolvedValue({ ...base, viriya_value: 2, business_hours: false });
    const onSaved = vi.fn();
    render(<SlaSettingsForm value={base} onSaved={onSaved} />);

    fireEvent.change(screen.getByLabelText("Target SLA Viriya"), { target: { value: "2" } });
    fireEvent.click(screen.getByLabelText("24 jam"));
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(save).toHaveBeenCalledWith({ viriya_value: 2, viriya_unit: "jam", customer_value: 3, customer_unit: "hari", business_hours: false, ...hours, hold_reminder_days: 1 });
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
  it("clears the error once a value is corrected (revisi T12)", async () => {
    save.mockRejectedValue(new Error("Target minimal 1."));
    render(<SlaSettingsForm value={base} onSaved={() => {}} />);

    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(screen.getByText("Target minimal 1.")).toBeTruthy());

    fireEvent.change(screen.getByLabelText("Target SLA Viriya"), { target: { value: "2" } });
    expect(screen.queryByText("Target minimal 1.")).toBeNull();
  });

  it("shows the mode choice as locked for the CEO (revisi T12)", () => {
    render(<SlaSettingsForm value={{ ...base, can_edit: false }} onSaved={() => {}} />);

    const radio = screen.getByLabelText("Jam kerja") as HTMLInputElement;
    expect(radio.disabled).toBe(true);
    expect((screen.getByLabelText("24 jam") as HTMLInputElement).disabled).toBe(true);
    expect(radio.closest("fieldset")?.className.split(/\s+/)).toEqual(expect.arrayContaining(["opacity-60", "cursor-not-allowed"]));
  });

  it("sets work days, hours and holidays", async () => {
    save.mockResolvedValue(base);
    render(<SlaSettingsForm value={base} onSaved={() => {}} />);

    expect(screen.getByText("1 hari kerja = 9 jam")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sab" }));
    fireEvent.click(screen.getByRole("button", { name: "Sen" }));
    fireEvent.change(screen.getByLabelText("Jam mulai"), { target: { value: "09:00" } });
    fireEvent.change(screen.getByLabelText("Jam selesai"), { target: { value: "15:30" } });
    expect(screen.getByText("1 hari kerja = 6 jam 30 menit")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Tanggal libur baru"), { target: { value: "2027-01-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Tambah tanggal" }));
    fireEvent.click(screen.getByRole("button", { name: "Hapus Jumat 25 Des 2026" }));
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0][0]).toMatchObject({ work_days: [2, 3, 4, 5, 6], work_start: "09:00", work_end: "15:30", holidays: ["2027-01-01"] });
  });

  it("hides work hours in 24-hour mode", () => {
    render(<SlaSettingsForm value={{ ...base, business_hours: false }} onSaved={() => {}} />);
    expect(screen.queryByLabelText("Jam mulai")).toBeNull();
  });
});
