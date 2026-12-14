import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ReplyHoldOption from "./ReplyHoldOption";

afterEach(cleanup);

describe("ReplyHoldOption (revisi B4)", () => {
  it("lets the PIC or Team Lead choose 'Masih kami kerjakan'", () => {
    const onChange = vi.fn();
    render(<ReplyHoldOption countsAsHold={false} picName="Sari" checked={false} onChange={onChange} />);

    fireEvent.click(screen.getByRole("checkbox"));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("explains instead of asking when the reply is always 'Masih kami kerjakan'", () => {
    render(<ReplyHoldOption countsAsHold picName="Dina DBA" checked={false} onChange={() => {}} />);

    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByText(/Anda bukan PIC atau Team Lead tiket ini/).textContent).toContain(
      'balasan Anda dikirim sebagai "Masih kami kerjakan". Giliran tetap di Viriya sampai PIC (Dina DBA) membalas, jadi customer tidak dianggap terlambat.'
    );
  });
});
