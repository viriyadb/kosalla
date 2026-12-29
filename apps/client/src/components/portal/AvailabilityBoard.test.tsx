import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor, within } from "@testing-library/react";
import AvailabilityBoard from "./AvailabilityBoard";
import { expectCardsOnPhone } from "@/test/responsive";
import {
  getMemberTickets,
  markAvailable,
  markUnavailable,
  previewReassign,
  saveReassign,
  type AvailabilityTeam,
} from "@/lib/availability";

vi.mock("@/lib/availability", async (orig) => {
  const real = await orig<typeof import("@/lib/availability")>();
  return {
    ...real,
    markUnavailable: vi.fn(),
    markAvailable: vi.fn(),
    getMemberTickets: vi.fn(),
    previewReassign: vi.fn(),
    saveReassign: vi.fn(),
    todayJakarta: () => "2026-12-01",
  };
});

const member = (over: Partial<AvailabilityTeam["members"][number]>) => ({
  user_id: 1,
  name: "X",
  is_lead: false,
  active_count: 0,
  last_assigned_at: null,
  available: true,
  status: "Tersedia",
  unavailable_until: null,
  unavailable_reason: null,
  unavailable_note: null,
  ...over,
});

const team: AvailabilityTeam = {
  id: 4,
  name: "Divisi Database",
  members: [
    member({ user_id: 1, name: "Budi Santoso", is_lead: true, active_count: 3 }),
    member({ user_id: 9, name: "Dimas Akbar", active_count: 2, available: false, status: "Cuti s.d. 4 Des", unavailable_until: "2026-12-04", unavailable_reason: "Cuti", unavailable_note: "Keluarga" }),
    member({ user_id: 5, name: "Sari Wulandari", active_count: 1 }),
  ],
};

beforeEach(() => {
  vi.mocked(markUnavailable).mockReset().mockResolvedValue({ message: "ok", data: null });
  vi.mocked(markAvailable).mockReset().mockResolvedValue({ message: "ok" });
  vi.mocked(getMemberTickets).mockReset().mockResolvedValue([
    { id: 11, ticket_number: "TCK-11", subject: "Query lambat", priority: "high", created_at: null, organization: "PT A" },
    { id: 12, ticket_number: "TCK-12", subject: "Backup gagal", priority: "low", created_at: null, organization: "PT B" },
  ]);
  vi.mocked(previewReassign).mockReset().mockResolvedValue([
    { ticket_id: 11, ticket_number: "TCK-11", subject: "Query lambat", priority: "high", to_user_id: 5, to_name: "Sari Wulandari", to_active_after: 2 },
  ]);
  vi.mocked(saveReassign).mockReset().mockResolvedValue({ message: "2 tiket dialihkan.", data: [] });
});
afterEach(() => cleanup());

function rowOf(name: string) {
  return screen.getByText(name).closest("tr") as HTMLElement;
}

describe("AvailabilityBoard", () => {
  it("shows load, status with reason, and the right actions per member", () => {
    render(<AvailabilityBoard teams={[team]} onChanged={vi.fn()} />);

    expect(screen.getByText("Divisi Database")).toBeTruthy();
    const dimas = rowOf("Dimas Akbar");
    expect(within(dimas).getByText("Cuti s.d. 4 Des")).toBeTruthy();
    expect(within(dimas).getByText("Keluarga")).toBeTruthy();
    expect(within(dimas).getByRole("button", { name: "Tandai tersedia" })).toBeTruthy();
    expect(within(dimas).getByRole("button", { name: "Alihkan tiket aktif" })).toBeTruthy();
    expect(within(rowOf("Sari Wulandari")).getByRole("button", { name: "Tandai tidak tersedia" })).toBeTruthy();
    expect(screen.getByText(/Status kembali sendiri/)).toBeTruthy();
  });

  it("marks a member unavailable with date, reason and note", async () => {
    const onChanged = vi.fn();
    render(<AvailabilityBoard teams={[team]} onChanged={onChanged} />);

    fireEvent.click(within(rowOf("Sari Wulandari")).getByRole("button", { name: "Tandai tidak tersedia" }));
    fireEvent.change(screen.getByLabelText("Sampai tanggal"), { target: { value: "2026-12-05" } });
    fireEvent.change(screen.getByLabelText("Alasan"), { target: { value: "Sakit" } });
    fireEvent.change(screen.getByLabelText("Catatan (opsional)"), { target: { value: "Demam" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(markUnavailable).toHaveBeenCalledWith(4, 5, { until: "2026-12-05", reason: "Sakit", note: "Demam" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it("marks a member available again", async () => {
    render(<AvailabilityBoard teams={[team]} onChanged={vi.fn()} />);

    fireEvent.click(within(rowOf("Dimas Akbar")).getByRole("button", { name: "Tandai tersedia" }));

    await waitFor(() => expect(markAvailable).toHaveBeenCalledWith(4, 9));
  });

  it("reassigns active tickets: preview updates with choices, then saves", async () => {
    const onChanged = vi.fn();
    render(<AvailabilityBoard teams={[team]} onChanged={onChanged} />);

    fireEvent.click(within(rowOf("Dimas Akbar")).getByRole("button", { name: "Alihkan tiket aktif" }));
    await screen.findByLabelText(/TCK-11/);
    await waitFor(() => expect(previewReassign).toHaveBeenLastCalledWith(4, 9, { ticketIds: [11, 12], mode: "auto", toUserId: null }));
    expect(await screen.findByText("jadi 2 tiket aktif")).toBeTruthy();

    fireEvent.click(screen.getByLabelText(/TCK-12/));
    fireEvent.click(screen.getByLabelText(/Semua ke satu orang/));
    fireEvent.change(screen.getByLabelText("Anggota tujuan"), { target: { value: "5" } });
    await waitFor(() => expect(previewReassign).toHaveBeenLastCalledWith(4, 9, { ticketIds: [11], mode: "one", toUserId: 5 }));

    fireEvent.click(screen.getByRole("button", { name: "Simpan pengalihan" }));
    await waitFor(() => expect(saveReassign).toHaveBeenCalledWith(4, 9, { ticketIds: [11], mode: "one", toUserId: 5 }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it("keeps the save button outside the scrolling list so it stays visible with many tickets", async () => {
    render(<AvailabilityBoard teams={[team]} onChanged={() => {}} />);

    fireEvent.click(within(rowOf("Dimas Akbar")).getByRole("button", { name: "Alihkan tiket aktif" }));
    await screen.findByLabelText(/TCK-11/);

    const scroll = screen.getByTestId("reassign-scroll");
    expect(scroll.closest(".overflow-y-auto")).toBeTruthy();
    expect(scroll.contains(screen.getByLabelText(/TCK-11/))).toBe(true);
    expect(screen.getByRole("button", { name: "Simpan pengalihan" }).closest(".overflow-y-auto")).toBeNull();
  });

  it("gives the availability toggle one fixed width so the reassign buttons line up", () => {
    render(<AvailabilityBoard teams={[team]} onChanged={() => {}} />);

    const toggles = [
      ...screen.getAllByRole("button", { name: "Tandai tidak tersedia" }),
      ...screen.getAllByRole("button", { name: "Tandai tersedia" }),
    ];
    expect(toggles.length).toBeGreaterThan(1);
    toggles.forEach((b) => expect(b.className).toContain("w-44"));
  });

  it("explains when there is no division to manage", () => {
    render(<AvailabilityBoard teams={[]} onChanged={vi.fn()} />);
    expect(screen.getByText("Anda bukan Team Lead divisi mana pun.")).toBeTruthy();
  });

  it("shows members as cards on phones (revisi T6)", () => {
    const { container } = render(<AvailabilityBoard teams={[team]} onChanged={vi.fn()} />);
    expectCardsOnPhone(container.querySelector("table"));
  });

  it("tujuan tampil di baris tiketnya; tiket yang tidak dicentang tidak dipindah", async () => {
    render(<AvailabilityBoard teams={[team]} onChanged={vi.fn()} />);
    fireEvent.click(within(rowOf("Dimas Akbar")).getByRole("button", { name: "Alihkan tiket aktif" }));

    const row = (await screen.findByLabelText(/TCK-11/)).closest("li") as HTMLElement;
    expect(await within(row).findByText("Sari Wulandari")).toBeTruthy();
    expect(within(row).getByText("jadi 2 tiket aktif")).toBeTruthy();
    expect(screen.getByText("2 dari 2 dipilih")).toBeTruthy();

    fireEvent.click(screen.getByLabelText(/TCK-12/));
    const other = screen.getByLabelText(/TCK-12/).closest("li") as HTMLElement;
    expect(within(other).getByText("Tidak dipindah")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Pilih semua" }));
    expect(screen.getByText("2 dari 2 dipilih")).toBeTruthy();
  });

  it("tanpa anggota lain yang tersedia: dijelaskan, tidak menghitung perkiraan, tombol simpan mati", async () => {
    const alone = { ...team, members: [member({ user_id: 9, name: "Dimas Akbar", active_count: 2 })] };
    render(<AvailabilityBoard teams={[alone]} onChanged={vi.fn()} />);
    fireEvent.click(within(rowOf("Dimas Akbar")).getByRole("button", { name: "Alihkan tiket aktif" }));

    expect(await screen.findByText(/Tidak ada anggota lain yang tersedia di Divisi Database/)).toBeTruthy();
    expect(screen.queryByLabelText("Anggota tujuan")).toBeNull();
    expect((screen.getByRole("button", { name: "Simpan pengalihan" }) as HTMLButtonElement).disabled).toBe(true);
    expect(previewReassign).not.toHaveBeenCalled();
  });
});
