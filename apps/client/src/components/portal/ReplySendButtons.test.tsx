import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ReplySendButtons from "./ReplySendButtons";

afterEach(cleanup);

describe("ReplySendButtons (pengganti centang 'Masih kami kerjakan')", () => {
  it("PIC/Team Lead chooses between an answer and an interim update", () => {
    const onSend = vi.fn();
    render(<ReplySendButtons mode="choice" onSend={onSend} />);

    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByText("Kabar sementara: customer belum perlu membalas.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Kirim jawaban" }));
    fireEvent.click(screen.getByRole("button", { name: "Kirim kabar sementara" }));
    expect(onSend.mock.calls).toEqual([[false], [true]]);
  });

  it("customers and internal notes get one plain send button", () => {
    const onSend = vi.fn();
    render(<ReplySendButtons mode="plain" onSend={onSend} />);

    expect(screen.queryByRole("button", { name: "Kirim kabar sementara" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Kirim" }));
    expect(onSend).toHaveBeenCalledWith(false);
  });

  it("other staff get one button and the 'Masih kami kerjakan' explanation (revisi B4)", () => {
    const onSend = vi.fn();
    render(<ReplySendButtons mode="auto-hold" picName="Dina DBA" onSend={onSend} />);

    expect(screen.getByText(/Anda bukan PIC atau Team Lead tiket ini/).textContent).toContain("PIC (Dina DBA)");
    fireEvent.click(screen.getByRole("button", { name: "Kirim balasan" }));
    expect(onSend).toHaveBeenCalledWith(false);
  });

  it("shows progress and respects disabled", () => {
    const onSend = vi.fn();
    render(<ReplySendButtons mode="choice" disabled busyLabel="Mengirim…" onSend={onSend} />);

    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(2);
    for (const b of buttons) expect(b.className).toContain("min-h-11");
    expect(buttons.every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
    expect(screen.getAllByText("Mengirim…").length).toBeGreaterThan(0);
  });
});
