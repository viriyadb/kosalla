import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const apiFetch = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ apiFetch }));

import { getTicketAssistantConversation } from "@/lib/assistant";
import { getTicketSla } from "@/lib/sla";
import { getTicketAi } from "@/lib/ticket-ai";
import { getTicketHistory } from "@/lib/ticket-assignment";
import { preloadTicket } from "./ticket-preload";

const paths = () => apiFetch.mock.calls.map(([path]) => path);

beforeEach(() => {
  vi.useFakeTimers();
  vi.advanceTimersByTime(60_000); // buang sisa muatan dari tes sebelumnya
  apiFetch.mockReset().mockImplementation((path: string) => Promise.resolve({ data: path, conversation: null }));
});
afterEach(() => vi.useRealTimers());

describe("preloadTicket", () => {
  it("staf: keempat data tiket diminta sekaligus dan tidak diminta dua kali", async () => {
    preloadTicket("5", true);
    expect(paths().sort()).toEqual([
      "/portal/tickets/5/history",
      "/portal/tickets/5/sla",
      "/tickets/5/ai",
      "/tickets/5/assistant-conversation",
    ]);

    await Promise.all([getTicketHistory(5), getTicketSla(5), getTicketAi(5), getTicketAssistantConversation(5)]);
    expect(apiFetch).toHaveBeenCalledTimes(4);
  });

  it("customer: hanya riwayat, tanpa data khusus staf", () => {
    preloadTicket("5", false);
    expect(paths()).toEqual(["/portal/tickets/5/history"]);
  });

  it("muat ulang setelahnya selalu mengambil data baru", async () => {
    preloadTicket("5", false);
    await getTicketHistory(5);
    await getTicketHistory(5);
    expect(apiFetch).toHaveBeenCalledTimes(2);
  });

  it("tidak dipakai untuk tiket lain", async () => {
    preloadTicket("5", false);
    await expect(getTicketHistory(6)).resolves.toBe("/portal/tickets/6/history");
  });

  it("muatan yang lama tidak terpakai dibuang, bukan ditampilkan", async () => {
    preloadTicket("5", false);
    vi.advanceTimersByTime(10_001);
    await getTicketHistory(5);
    expect(apiFetch).toHaveBeenCalledTimes(2);
  });

  it("kegagalan sampai ke pemakainya", async () => {
    apiFetch.mockRejectedValueOnce(new Error("Tidak boleh"));
    preloadTicket("5", false);
    await expect(getTicketHistory(5)).rejects.toThrow("Tidak boleh");
  });
});
