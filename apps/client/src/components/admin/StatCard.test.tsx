import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { StatCard } from "./ui";

afterEach(cleanup);

describe("StatCard (temuan uji browser: label terpotong di HP)", () => {
  it("wraps a long label instead of truncating it", () => {
    render(<StatCard icon={<span />} value={2} label="Menunggu balasan Anda > 1 hari" />);

    const label = screen.getByText("Menunggu balasan Anda > 1 hari");
    expect(label.className).not.toContain("truncate");
  });
});
