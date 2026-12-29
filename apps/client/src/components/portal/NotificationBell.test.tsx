import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { act, render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/inbox", async (orig) => ({
  ...(await orig<typeof import("@/lib/inbox")>()),
  getInbox: vi.fn(),
  getUnreadCount: vi.fn(),
  markRead: vi.fn(),
  markAllRead: vi.fn(),
}));

import { INBOX_CHANGED, getInbox, getUnreadCount, markAllRead, markRead, type InboxItem } from "@/lib/inbox";
import NotificationBell from "./NotificationBell";

const items: InboxItem[] = [
  { id: "1", kind: "mention", title: "Anda disebut oleh Sari", message: "TCK-1 · cek index", ticket_id: 7, ticket_number: "TCK-1", read_at: null, created_at: new Date().toISOString() },
  { id: "2", kind: "closed", title: "Tiket ditutup", message: "TCK-2", ticket_id: 9, ticket_number: "TCK-2", read_at: "2026-12-01T00:00:00Z", created_at: "2026-11-21T01:30:00Z" },
];

beforeEach(() => {
  push.mockReset();
  vi.mocked(getUnreadCount).mockReset().mockResolvedValue(1);
  vi.mocked(getInbox).mockReset().mockImplementation(async (filter) => ({ items: filter === "unread" ? [items[0]] : items, unread: 1 }));
  vi.mocked(markRead).mockReset().mockResolvedValue(0);
  vi.mocked(markAllRead).mockReset().mockResolvedValue(undefined);
});
afterEach(() => cleanup());

async function open() {
  render(<NotificationBell />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Notifikasi, 1 belum dibaca" })).toBeTruthy());
  fireEvent.click(screen.getByRole("button", { name: "Notifikasi, 1 belum dibaca" }));
  await waitFor(() => expect(screen.getByText("Anda disebut oleh Sari")).toBeTruthy());
}

describe("NotificationBell", () => {
  it("shows the unread count and lists items when opened", async () => {
    await open();
    expect(screen.getByText("Tiket ditutup")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Belum dibaca (1)" })).toBeTruthy();
  });

  it("filters to unread", async () => {
    await open();
    fireEvent.click(screen.getByRole("tab", { name: "Belum dibaca (1)" }));
    await waitFor(() => expect(screen.queryByText("Tiket ditutup")).toBeNull());
    expect(getInbox).toHaveBeenLastCalledWith("unread");
  });

  it("a PM queue reminder opens the distribution page (revisi B6)", async () => {
    vi.mocked(getInbox).mockResolvedValue({
      items: [{ ...items[0], id: "3", kind: "pm_reminder", title: "Tiket proyek menunggu distribusi 2 jam" }],
      unread: 1,
    });
    render(<NotificationBell />);
    fireEvent.click(await screen.findByRole("button", { name: "Notifikasi, 1 belum dibaca" }));
    fireEvent.click(await screen.findByText("Tiket proyek menunggu distribusi 2 jam"));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/portal/distribution"));
  });

  it("clicking an item marks it read and opens the ticket", async () => {
    await open();
    fireEvent.click(screen.getByText("Anda disebut oleh Sari"));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/portal/tickets/7"));
    expect(markRead).toHaveBeenCalledWith("1");
  });

  it("marks everything read", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Tandai semua dibaca" }));
    await waitFor(() => expect(markAllRead).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole("button", { name: "Notifikasi, tidak ada yang belum dibaca" })).toBeTruthy());
  });

  it("shows an empty state for the unread tab", async () => {
    vi.mocked(getInbox).mockImplementation(async () => ({ items: [], unread: 0 }));
    vi.mocked(getUnreadCount).mockResolvedValue(0);
    render(<NotificationBell />);
    await waitFor(() => expect(getUnreadCount).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Notifikasi, tidak ada yang belum dibaca" }));
    fireEvent.click(await screen.findByRole("tab", { name: "Belum dibaca (0)" }));
    expect(await screen.findByText("Tidak ada notifikasi yang belum dibaca.")).toBeTruthy();
  });

  it("refreshes the count when a ticket marks its bells read (revisi T14)", async () => {
    render(<NotificationBell />);
    await waitFor(() => expect(getUnreadCount).toHaveBeenCalledTimes(1));

    vi.mocked(getUnreadCount).mockResolvedValue(0);
    act(() => {
      window.dispatchEvent(new Event(INBOX_CHANGED));
    });
    await waitFor(() => expect(getUnreadCount).toHaveBeenCalledTimes(2));
  });
});
