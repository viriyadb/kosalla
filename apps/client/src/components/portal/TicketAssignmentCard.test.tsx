import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import TicketAssignmentCard from "./TicketAssignmentCard";
import { changeTicketPic, getPicCandidates, type TicketAssignment } from "@/lib/ticket-assignment";

vi.mock("@/lib/ticket-assignment", async (orig) => {
  const real = await orig<typeof import("@/lib/ticket-assignment")>();
  return { ...real, getPicCandidates: vi.fn(), changeTicketPic: vi.fn() };
});

const candidates = vi.mocked(getPicCandidates);
const change = vi.mocked(changeTicketPic);

const auto: TicketAssignment = {
  state: "auto",
  team: { id: 4, name: "Divisi Database" },
  pic: { id: 2, name: "Sari Wulandari" },
  at: "2026-11-24T03:42:00Z",
  reason: "Tiket aktif paling sedikit (2), seri dengan 1 orang lain; paling lama tidak dapat tiket.",
  by: null,
  candidates: [
    { user_id: 2, name: "Sari Wulandari", is_lead: false, active_count: 2, last_assigned_at: "2026-11-21T03:00:00Z", available: true, status: "Tersedia", result: "Terpilih" },
    { user_id: 3, name: "Andi Pratama", is_lead: false, active_count: 2, last_assigned_at: "2026-11-23T03:00:00Z", available: true, status: "Tersedia", result: "Seri, lebih baru dapat tiket" },
    { user_id: 1, name: "Budi Santoso", is_lead: true, active_count: 4, last_assigned_at: null, available: true, status: "Tersedia", result: "Beban lebih banyak" },
  ],
};

beforeEach(() => {
  candidates.mockReset();
  change.mockReset();
});
afterEach(() => cleanup());

describe("TicketAssignmentCard", () => {
  it("shows the PIC, mode, reason, and candidate table", () => {
    render(<TicketAssignmentCard ticketId={7} assignment={auto} canChangePic={false} onChanged={vi.fn()} />);

    expect(screen.getAllByText("Sari Wulandari").length).toBeGreaterThan(0);
    expect(screen.getByText("Otomatis")).toBeTruthy();
    expect(screen.getByText("PIC · Divisi Database")).toBeTruthy();
    expect(screen.getByText(auto.reason!)).toBeTruthy();
    const reasons = screen.getByText("Alasan pemilihan PIC");
    expect(reasons.className).toContain("text-sm font-semibold text-[var(--k-ink)]");
    expect(reasons.className).not.toMatch(/uppercase|tracking-widest/);
    expect(screen.getByRole("heading", { level: 2, name: "Penugasan" })).toBeTruthy();
    expect(screen.getByText("Budi Santoso (Team Lead)")).toBeTruthy();
    expect(screen.getByText("Seri, lebih baru dapat tiket")).toBeTruthy();
    expect(screen.getByText("Belum pernah")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ganti PIC" })).toBeNull();
  });

  it("shows waiting and manual states", () => {
    const { rerender } = render(
      <TicketAssignmentCard
        ticketId={7}
        assignment={{ ...auto, state: "waiting", pic: null, candidates: [], reason: "Belum ada anggota divisi yang tersedia. Sistem mencoba lagi setiap 10 menit." }}
        canChangePic={false}
        onChanged={vi.fn()}
      />
    );
    expect(screen.getByText("Menunggu PIC")).toBeTruthy();
    expect(screen.getByText("Belum ada PIC")).toBeTruthy();

    rerender(
      <TicketAssignmentCard
        ticketId={7}
        assignment={{ ...auto, state: "manual", reason: "Cuti · Sari cuti", by: { id: 1, name: "Budi Santoso" }, candidates: null }}
        canChangePic={false}
        onChanged={vi.fn()}
      />
    );
    expect(screen.getByText("Diganti Team Lead")).toBeTruthy();
    expect(screen.getByText("Diganti oleh Budi Santoso")).toBeTruthy();
    expect(screen.queryByText("Alasan pemilihan PIC")).toBeNull();
  });

  it("offers 'Pilih PIC' for a ticket without division and PIC", async () => {
    candidates.mockResolvedValue([]);
    const none: TicketAssignment = { state: "none", team: null, pic: null, at: null, reason: null, by: null, candidates: null };
    render(<TicketAssignmentCard ticketId={7} assignment={none} canChangePic onChanged={vi.fn()} />);

    expect(screen.getByText("Tiket belum masuk divisi")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ganti PIC" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Pilih PIC" }));
    await waitFor(() => expect(candidates).toHaveBeenCalledWith(7));
    expect(screen.getByRole("heading", { name: "Pilih PIC" })).toBeTruthy();
  });

  it("validates and saves a PIC change, then calls onChanged", async () => {
    candidates.mockResolvedValue([
      { user_id: 2, name: "Sari Wulandari", is_lead: false, active_count: 2, last_assigned_at: null, available: true, status: "Tersedia", is_current: true },
      { user_id: 3, name: "Andi Pratama", is_lead: false, active_count: 2, last_assigned_at: null, available: true, status: "Tersedia", is_current: false },
      { user_id: 1, name: "Budi Santoso", is_lead: true, active_count: 4, last_assigned_at: null, available: true, status: "Tersedia", is_current: false },
    ]);
    change.mockResolvedValue({ message: "PIC diganti", data: {} });
    const onChanged = vi.fn();
    render(<TicketAssignmentCard ticketId={7} assignment={auto} canChangePic onChanged={onChanged} />);

    fireEvent.click(screen.getByRole("button", { name: "Ganti PIC" }));
    const select = (await screen.findByLabelText("PIC baru")) as HTMLSelectElement;
    await screen.findByRole("option", { name: "Andi Pratama · 2 tiket aktif" });
    expect(screen.getByRole("option", { name: "Budi Santoso (Team Lead) · 4 tiket aktif" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: /Sari Wulandari/ })).toBeNull();

    fireEvent.change(select, { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("Alasan"), { target: { value: "Lainnya" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect(await screen.findByText("Catatan wajib diisi kalau alasannya Lainnya.")).toBeTruthy();
    expect(change).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Catatan/), { target: { value: "Andi pegang migrasi skema" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(change).toHaveBeenCalledWith(7, { user_id: 3, reason: "Lainnya", note: "Andi pegang migrasi skema" });
  });

  it("shows the server message when saving fails", async () => {
    candidates.mockResolvedValue([
      { user_id: 3, name: "Andi Pratama", is_lead: false, active_count: 2, last_assigned_at: null, available: true, status: "Tersedia", is_current: false },
    ]);
    change.mockRejectedValue(new Error("Hanya Team Lead divisi ini yang bisa mengganti PIC."));
    render(<TicketAssignmentCard ticketId={7} assignment={auto} canChangePic onChanged={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Ganti PIC" }));
    await screen.findByRole("option", { name: "Andi Pratama · 2 tiket aktif" });
    fireEvent.change(screen.getByLabelText("PIC baru"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("Alasan"), { target: { value: "Cuti" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    expect(await screen.findByText("Hanya Team Lead divisi ini yang bisa mengganti PIC.")).toBeTruthy();
  });
});
