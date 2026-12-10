import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import { INBOX_CHANGED, getInbox, getUnreadCount, markAllRead, markRead, markTicketRead, whenLabel } from "./inbox";

const mocked = vi.mocked(apiFetch);

beforeEach(() => {
  mocked.mockReset();
});

describe("lib/inbox", () => {
  it("GETs all or unread items with the unread count", async () => {
    mocked.mockResolvedValue({ data: [{ id: "a" }], unread: 3 });
    expect(await getInbox()).toEqual({ items: [{ id: "a" }], unread: 3 });
    expect(mocked).toHaveBeenLastCalledWith("/portal/inbox");

    await getInbox("unread");
    expect(mocked).toHaveBeenLastCalledWith("/portal/inbox?filter=unread");
  });

  it("reads the unread count", async () => {
    mocked.mockResolvedValue({ unread: 2 });
    expect(await getUnreadCount()).toBe(2);
    expect(mocked).toHaveBeenCalledWith("/portal/inbox/count");
  });

  it("marks one or all as read", async () => {
    mocked.mockResolvedValue({ unread: 0 });
    await markRead("x-1");
    expect(mocked).toHaveBeenLastCalledWith("/portal/inbox/x-1/read", { method: "POST" });
    await markAllRead();
    expect(mocked).toHaveBeenLastCalledWith("/portal/inbox/read-all", { method: "POST" });
  });

  it("labels time like the mockup", () => {
    const now = new Date("2026-12-08T10:00:00+07:00");
    expect(whenLabel("2026-12-08T09:59:40+07:00", now)).toBe("Baru saja");
    expect(whenLabel("2026-12-08T09:55:00+07:00", now)).toBe("5 menit lalu");
    expect(whenLabel("2026-12-08T09:00:00+07:00", now)).toBe("1 jam lalu");
    expect(whenLabel("2026-12-07T08:30:00+07:00", now)).toBe("Kemarin 08.30");
    expect(whenLabel("2026-11-21T08:30:00+07:00", now)).toBe("21 Nov");
  });
});

describe("markTicketRead (revisi T14)", () => {
  it("posts to the ticket endpoint and tells the bell to refresh", async () => {
    mocked.mockResolvedValue({ unread: 2 });
    const heard = vi.fn();
    window.addEventListener(INBOX_CHANGED, heard);

    await expect(markTicketRead(10)).resolves.toBe(2);
    expect(mocked).toHaveBeenCalledWith("/portal/inbox/ticket/10/read", { method: "POST" });
    expect(heard).toHaveBeenCalledTimes(1);
    window.removeEventListener(INBOX_CHANGED, heard);
  });
});
