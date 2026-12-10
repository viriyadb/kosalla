import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import PicField from "./PicField";

afterEach(cleanup);

describe("PicField (revisi T9 + B13)", () => {
  it("asks to pick a product first", () => {
    render(<PicField hasProduct={false} loading={false} teamName="" showTeam={false} />);
    expect(screen.getByText("Pilih produk dulu")).toBeTruthy();
  });

  it("hides the division name from customers and does not truncate the hint", () => {
    render(<PicField hasProduct loading={false} teamName="Tim Database Uji" showTeam={false} />);
    const hint = screen.getByText("Dipilih otomatis setelah tiket dikirim.");
    expect(hint.className).not.toContain("truncate");
    expect(screen.queryByText("Tim Database Uji")).toBeNull();
  });

  it("shows the division name to superadmin", () => {
    render(<PicField hasProduct loading={false} teamName="Tim Database Uji" showTeam />);
    expect(screen.getByText("Tim Database Uji")).toBeTruthy();
    expect(screen.getByText("Dipilih otomatis setelah tiket dikirim.")).toBeTruthy();
  });

  it("explains a product without division", () => {
    render(<PicField hasProduct loading={false} teamName="" showTeam={false} />);
    expect(screen.getByText("Tim Viriya akan memilih penanganan tiket ini.")).toBeTruthy();
  });
});
