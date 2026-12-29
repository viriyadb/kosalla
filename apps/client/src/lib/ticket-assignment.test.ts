import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import {
  PIC_CHANGE_REASONS,
  assignmentStateLabel,
  changeTicketPic,
  getPicCandidates,
  getTicketHistory,
  validatePicChange,
} from "./ticket-assignment";

const mocked = vi.mocked(apiFetch);

beforeEach(() => {
  mocked.mockReset();
});

describe("lib/ticket-assignment API", () => {
  it("getTicketHistory GETs the history endpoint and unwraps data", async () => {
    mocked.mockResolvedValue({ data: [{ id: 1, type: "created", title: "Tiket dibuat oleh A" }] });

    const items = await getTicketHistory(7);

    expect(mocked).toHaveBeenCalledWith("/portal/tickets/7/history");
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe("Tiket dibuat oleh A");
  });

  it("getTicketHistory returns [] when data is missing", async () => {
    mocked.mockResolvedValue({});
    expect(await getTicketHistory(7)).toEqual([]);
  });

  it("getPicCandidates GETs the candidates endpoint", async () => {
    mocked.mockResolvedValue({ data: [{ user_id: 3, name: "Andi", active_count: 2 }] });

    const rows = await getPicCandidates("9");

    expect(mocked).toHaveBeenCalledWith("/portal/tickets/9/pic-candidates");
    expect(rows[0].user_id).toBe(3);
  });

  it("changeTicketPic PATCHes JSON with trimmed note (null when empty)", async () => {
    mocked.mockResolvedValue({ message: "PIC diganti", data: {} });

    await changeTicketPic(5, { user_id: 3, reason: "Cuti", note: "  Sari cuti  " });
    await changeTicketPic(5, { user_id: 3, reason: "Cuti", note: "   " });

    expect(mocked.mock.calls[0][0]).toBe("/portal/tickets/5/pic");
    const init = mocked.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(String(init.body))).toEqual({ user_id: 3, reason: "Cuti", note: "Sari cuti" });
    expect(JSON.parse(String((mocked.mock.calls[1][1] as RequestInit).body)).note).toBeNull();
  });
});

describe("lib/ticket-assignment helpers", () => {
  it("lists change reasons in mockup order", () => {
    expect(PIC_CHANGE_REASONS).toEqual([
      "Butuh keahlian khusus",
      "Beban kerja",
      "Cuti",
      "Sakit",
      "Dinas luar",
      "Lainnya",
    ]);
  });

  it("labels assignment states in Indonesian", () => {
    expect(assignmentStateLabel("auto")).toBe("Otomatis");
    expect(assignmentStateLabel("manual")).toBe("Diganti Team Lead");
    expect(assignmentStateLabel("waiting")).toBe("Menunggu PIC");
    expect(assignmentStateLabel("pm")).toBe("Menunggu PM");
    expect(assignmentStateLabel("none")).toBe("Belum tercatat");
  });

  it("validatePicChange requires pic, reason, and a note for Lainnya", () => {
    expect(validatePicChange({ user_id: null, reason: "Cuti", note: "" })).toBe("PIC baru wajib dipilih.");
    expect(validatePicChange({ user_id: 3, reason: "", note: "" })).toBe("Alasan wajib dipilih.");
    expect(validatePicChange({ user_id: 3, reason: "Lainnya", note: "  " })).toBe(
      "Catatan wajib diisi kalau alasannya Lainnya."
    );
    expect(validatePicChange({ user_id: 3, reason: "Lainnya", note: "ok" })).toBeNull();
    expect(validatePicChange({ user_id: 3, reason: "Cuti", note: "" })).toBeNull();
  });
});
