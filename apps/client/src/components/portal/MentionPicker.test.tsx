import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";

vi.mock("@/lib/mentions", async (orig) => ({
  ...(await orig<typeof import("@/lib/mentions")>()),
  getMentionCandidates: vi.fn(),
}));

import { getMentionCandidates } from "@/lib/mentions";
import MentionPicker from "./MentionPicker";

const mocked = vi.mocked(getMentionCandidates);
const people = [
  { id: 1, name: "Budi Santoso", team: "Divisi Database" },
  { id: 2, name: "Sari Wulandari", team: "Divisi Aplikasi" },
];

beforeEach(() => {
  mocked.mockReset();
  mocked.mockResolvedValue(people);
});
afterEach(() => cleanup());

describe("MentionPicker", () => {
  it("loads candidates on open, filters by name, and adds the picked one", async () => {
    const onChange = vi.fn();
    render(<MentionPicker ticketId={7} selected={[]} onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Sebut rekan" }));
    await waitFor(() => expect(screen.getByRole("option", { name: "Sari Wulandari" })).toBeTruthy());
    expect(mocked).toHaveBeenCalledWith(7);

    fireEvent.change(screen.getByRole("searchbox", { name: "Cari rekan" }), { target: { value: "sar" } });
    expect(screen.queryByRole("option", { name: "Budi Santoso" })).toBeNull();
    fireEvent.click(screen.getByRole("option", { name: "Sari Wulandari" }));

    expect(onChange).toHaveBeenCalledWith([{ id: 2, name: "Sari Wulandari", team: "Divisi Aplikasi" }]);
  });

  it("labels each colleague with their team", async () => {
    render(<MentionPicker ticketId={7} selected={[]} onChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Sebut rekan" }));

    await waitFor(() => expect(screen.getByText("Divisi Database")).toBeTruthy());
  });

  it("shows chips and removes one", () => {
    const onChange = vi.fn();
    render(<MentionPicker ticketId={7} selected={people} onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Hapus Budi Santoso" }));

    expect(onChange).toHaveBeenCalledWith([{ id: 2, name: "Sari Wulandari", team: "Divisi Aplikasi" }]);
  });

  it("hides the add button at the limit", () => {
    const ten = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, name: `Staf ${i + 1}` }));
    render(<MentionPicker ticketId={7} selected={ten} onChange={() => {}} />);

    expect(screen.queryByRole("button", { name: "Sebut rekan" })).toBeNull();
    expect(screen.getByText("Maksimal 10 rekan per catatan.")).toBeTruthy();
  });

  it("shows a load error", async () => {
    mocked.mockRejectedValue(new Error("Forbidden"));
    render(<MentionPicker ticketId={7} selected={[]} onChange={() => {}} />);

    fireEvent.click(screen.getByRole("button", { name: "Sebut rekan" }));

    await waitFor(() => expect(screen.getByText("Forbidden")).toBeTruthy());
  });
});
