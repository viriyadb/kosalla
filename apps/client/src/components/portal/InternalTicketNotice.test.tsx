import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import InternalTicketNotice from "./InternalTicketNotice";

describe("InternalTicketNotice", () => {
  it("menandai tiket internal beserta tim tujuannya", () => {
    render(<InternalTicketNotice teamName="Tim RND Uji" />);
    expect(screen.getByText("Tiket internal")).toBeTruthy();
    // Nama tim apa adanya, tanpa "tim" ganda.
    expect(screen.getByText("Ditangani Tim RND Uji. Tidak terlihat oleh customer.")).toBeTruthy();
  });

  it("tanpa nama tim tetap menjelaskan", () => {
    render(<InternalTicketNotice teamName={null} />);
    expect(screen.getByText("Ditangani tim tujuan internal. Tidak terlihat oleh customer.")).toBeTruthy();
  });
});
