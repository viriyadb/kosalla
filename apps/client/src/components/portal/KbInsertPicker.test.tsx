import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";

vi.mock("@/lib/kb-insert", async (orig) => ({ ...(await orig<typeof import("@/lib/kb-insert")>()), getKbCandidates: vi.fn() }));

import { getKbCandidates, type KbCandidate } from "@/lib/kb-insert";
import KbInsertPicker from "./KbInsertPicker";

const mocked = vi.mocked(getKbCandidates);
const slow: KbCandidate = { id: 1, title: "Mengatasi query lambat", slug: "q", product_name: "PostgreSQL", uses: 2 };
const backup: KbCandidate = { id: 2, title: "Backup harian gagal", slug: "b", product_name: "PostgreSQL", uses: 0 };

beforeEach(() => {
  mocked.mockReset();
  mocked.mockImplementation(async (_id, q) => (q ? [backup] : [slow]));
});
afterEach(() => cleanup());

describe("KbInsertPicker", () => {
  it("opens with suggestions from the subject and picks one", async () => {
    const onChange = vi.fn();
    render(<KbInsertPicker ticketId={7} selected={[]} onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Sisipkan artikel KB" }));
    await waitFor(() => expect(screen.getByText("Mengatasi query lambat")).toBeTruthy());
    expect(screen.getByText("Saran dari subject tiket")).toBeTruthy();
    expect(screen.getByText(/Dipakai di 2 tiket/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Sisipkan Mengatasi query lambat" }));
    expect(onChange).toHaveBeenCalledWith([slow]);
  });

  it("searches by title", async () => {
    render(<KbInsertPicker ticketId={7} selected={[]} onChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Sisipkan artikel KB" }));
    await waitFor(() => expect(mocked).toHaveBeenCalledWith(7, ""));

    fireEvent.change(screen.getByRole("searchbox", { name: "Cari artikel" }), { target: { value: "backup" } });
    fireEvent.submit(screen.getByRole("searchbox", { name: "Cari artikel" }).closest("form")!);

    await waitFor(() => expect(screen.getByText("Backup harian gagal")).toBeTruthy());
    expect(mocked).toHaveBeenLastCalledWith(7, "backup");
  });

  it("shows chosen articles as removable chips and stops at three", () => {
    const onChange = vi.fn();
    const three = [slow, backup, { ...backup, id: 3, title: "Tiga" }];
    render(<KbInsertPicker ticketId={7} selected={three} onChange={onChange} />);

    expect(screen.queryByRole("button", { name: "Sisipkan artikel KB" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Lepas Tiga" }));
    expect(onChange).toHaveBeenCalledWith([slow, backup]);
  });
});
