import { describe, it, expect } from "vitest";
import { ticketFacts, formatDuration, formatAgo, type CommentFactInput } from "./ticket-facts";

const fmt = (iso: string) => `F(${iso})`;
const now = new Date("2026-12-02T10:40:00Z");
const MIN = 60_000;
const HOUR = 60 * MIN;

const staff = { name: "Andi Pratama", master_role: "viriyastaff", master_role_id: 2 };
const customer = { name: "Hendra Gunawan", master_role: "custstaff", master_role_id: 3 };

const openTicket = { status: "open", created_at: "2026-11-21T09:40:00Z", creator_name: "Hendra Gunawan" };
const reply = (created_at: string, user: CommentFactInput["user"], is_internal = false): CommentFactInput => ({ created_at, user, is_internal });

describe("lib/ticket-facts ticketFacts", () => {
  it("open ticket: created, open duration, last reply from Viriya as seen by the customer", () => {
    const facts = ticketFacts(openTicket, [reply("2026-12-02T08:40:00Z", staff)], false, now, fmt);

    expect(facts).toEqual([
      { label: "Dibuat", value: "F(2026-11-21T09:40:00Z)", by: "Hendra Gunawan" },
      { label: "Terbuka", value: "11 hari 1 jam" },
      { label: "Pesan terakhir:", value: "Andi Pratama (Viriya), 2 jam lalu" },
    ]);
  });

  it("closed ticket: closed by and handling time", () => {
    const facts = ticketFacts(
      { status: "closed", created_at: "2026-11-09T08:30:00Z", creator_name: "Hendra Gunawan", closed_at: "2026-11-09T11:40:00Z", closed_by_name: "Andi Pratama" },
      [],
      true,
      now,
      fmt,
    );

    expect(facts).toEqual([
      { label: "Dibuat", value: "F(2026-11-09T08:30:00Z)", by: "Hendra Gunawan" },
      { label: "Ditutup", value: "F(2026-11-09T11:40:00Z)", by: "Andi Pratama" },
      { label: "Lama penanganan", value: "3 jam 10 menit" },
    ]);
  });

  it("closed status without closed_at never shows Terbuka", () => {
    const facts = ticketFacts({ status: "Closed", created_at: "2026-01-01T00:00:00Z" }, [], true, now, fmt);

    expect(facts.map((f) => f.label)).toEqual(["Dibuat", "Ditutup"]);
    expect(facts[1]).toEqual({ label: "Ditutup", value: "" });
  });

  it("treats the legacy 'close' status as closed, like the ticket page does", () => {
    const facts = ticketFacts({ status: "close", created_at: "2026-01-01T00:00:00Z" }, [], true, now, fmt);
    expect(facts.map((f) => f.label)).toEqual(["Dibuat", "Ditutup"]);
  });

  it("reopened ticket (closed_at cleared) is open again", () => {
    const facts = ticketFacts({ ...openTicket, closed_at: null, closed_by_name: null }, [], true, now, fmt);
    expect(facts.map((f) => f.label)).toEqual(["Dibuat", "Terbuka"]);
  });

  it("closed ticket with unknown closer has no 'by'", () => {
    const facts = ticketFacts({ status: "closed", created_at: "2026-11-09T08:30:00Z", closed_at: "2026-11-09T09:00:00Z", closed_by_name: null }, [], true, now, fmt);
    expect(facts[1]).toEqual({ label: "Ditutup", value: "F(2026-11-09T09:00:00Z)" });
  });

  it("labels the origin of the last message for staff and customers", () => {
    const last = (comments: CommentFactInput[], staffView: boolean) =>
      ticketFacts(openTicket, comments, staffView, now, fmt).at(-1)?.value;

    expect(last([reply("2026-12-02T10:35:00Z", { ...staff, name: "Sari Wulandari" }, true)], true)).toBe("Sari Wulandari (catatan internal), 5 menit lalu");
    expect(last([reply("2026-12-02T10:35:00Z", customer)], true)).toBe("Hendra Gunawan (customer), 5 menit lalu");
    expect(last([reply("2026-12-02T10:35:00Z", customer)], false)).toBe("Hendra Gunawan, 5 menit lalu");
  });

  it("picks the newest reply regardless of order", () => {
    const comments = [reply("2026-12-01T10:00:00Z", customer), reply("2026-12-02T10:10:00Z", staff), reply("2026-11-30T10:00:00Z", customer)];
    expect(ticketFacts(openTicket, comments, true, now, fmt).at(-1)?.value).toBe("Andi Pratama (Viriya), 30 menit lalu");
  });

  it("names a deleted sender 'Pengguna'", () => {
    expect(ticketFacts(openTicket, [reply("2026-12-02T10:35:00Z", null)], false, now, fmt).at(-1)?.value).toBe("Pengguna, 5 menit lalu");
  });

  it("omits the last message fact when there are no replies", () => {
    expect(ticketFacts(openTicket, [], true, now, fmt).map((f) => f.label)).not.toContain("Pesan terakhir:");
  });
});

describe("lib/ticket-facts formatDuration", () => {
  it.each([
    [25 * MIN, "25 menit"],
    [3 * HOUR, "3 jam"],
    [3 * HOUR + 10 * MIN, "3 jam 10 menit"],
    [24 * HOUR, "1 hari"],
    [11 * 24 * HOUR + HOUR, "11 hari 1 jam"],
  ])("%d ms → %s", (ms, text) => {
    expect(formatDuration(ms)).toBe(text);
  });
});

describe("lib/ticket-facts formatAgo", () => {
  it("never goes negative when the client clock is behind", () => {
    expect(formatAgo(new Date(now.getTime() + 30_000).toISOString(), now, fmt)).toBe("0 menit lalu");
  });

  it("uses minutes, hours, then the formatted date", () => {
    expect(formatAgo(new Date(now.getTime() - 59 * MIN).toISOString(), now, fmt)).toBe("59 menit lalu");
    expect(formatAgo(new Date(now.getTime() - 2 * HOUR).toISOString(), now, fmt)).toBe("2 jam lalu");
    const old = new Date(now.getTime() - 25 * HOUR).toISOString();
    expect(formatAgo(old, now, fmt)).toBe(`F(${old})`);
  });
});
