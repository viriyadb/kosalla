import { describe, it, expect } from "vitest";
import { ticketFacts, formatDuration, formatAgo, formatSize, shortDateTime, type CommentFactInput, type TicketFactInput } from "./ticket-facts";

const fmt = (iso: string) => `F(${iso})`;
const now = new Date("2026-12-01T10:40:00Z");
const MIN = 60_000;
const HOUR = 60 * MIN;

const staff = { name: "Andi Pratama", master_role: "viriyastaff", master_role_id: 2 };
const customer = { name: "Hendra Gunawan", master_role: "custstaff", master_role_id: 3 };

const reply = (
  created_at: string,
  user: CommentFactInput["user"],
  is_internal = false,
  sizes: number[] = [],
): CommentFactInput => ({ created_at, user, is_internal, attachments: sizes.map((size) => ({ size })) });

const openTicket: TicketFactInput = {
  status: "open",
  created_at: "2026-11-21T09:14:00Z",
  creator_name: "Hendra Gunawan",
  attachments: [{ size: 8_808_038 }],
};

// Sengaja tidak urut (API mengirim terbaru dulu) dan berisi catatan internal.
const conversation = [
  reply("2026-11-28T16:40:00Z", customer),
  reply("2026-12-01T08:55:00Z", staff, true, [2048]),
  reply("2026-11-21T09:20:00Z", customer),
  reply("2026-11-21T10:02:00Z", staff, false, [671_089]),
];

const cell = (facts: ReturnType<typeof ticketFacts>, label: string) => facts.find((f) => f.label === label);

describe("lib/ticket-facts ticketFacts", () => {
  it("open ticket seen by staff: all eight cells", () => {
    expect(ticketFacts(openTicket, conversation, true, now, fmt)).toEqual([
      { label: "Terbuka", value: "10 hari 1 jam" },
      { label: "Menunggu", value: "Balasan Viriya", detail: "· sejak F(2026-11-28T16:40:00Z)" },
      { label: "Respons pertama", value: "48 menit", detail: "setelah dibuat" },
      { label: "Dibuat", value: "F(2026-11-21T09:14:00Z)", detail: "· Hendra Gunawan" },
      { label: "Ditutup", value: "belum", empty: true },
      { label: "Percakapan", value: "3 pesan", detail: "· 1 catatan internal" },
      { label: "Lampiran", value: "2 file", detail: "· 9,0 MB" },
      { label: "Pesan terakhir", value: "Andi Pratama (catatan internal)", detail: "· 1 jam lalu" },
    ]);
  });

  it("customer never gets anything from internal notes, even if the data contains one", () => {
    const facts = ticketFacts(openTicket, conversation, false, now, fmt);

    expect(cell(facts, "Percakapan")).toEqual({ label: "Percakapan", value: "3 pesan" });
    expect(cell(facts, "Pesan terakhir")).toEqual({ label: "Pesan terakhir", value: "Hendra Gunawan", detail: "· F(2026-11-28T16:40:00Z)" });
    expect(cell(facts, "Lampiran")).toEqual({ label: "Lampiran", value: "2 file", detail: "· 9,0 MB" });
    expect(JSON.stringify(facts)).not.toContain("catatan internal");
  });

  it("staff does not count attachments of internal notes either", () => {
    const facts = ticketFacts({ ...openTicket, attachments: [] }, [reply("2026-12-01T08:55:00Z", staff, true, [5_000_000])], true, now, fmt);
    expect(cell(facts, "Lampiran")).toEqual({ label: "Lampiran", value: "tidak ada", empty: true });
    expect(cell(facts, "Percakapan")).toEqual({ label: "Percakapan", value: "belum ada pesan", detail: "· 1 catatan internal", empty: true });
  });

  it("waiting on the customer after a public Viriya reply", () => {
    const comments = [reply("2026-11-21T09:20:00Z", customer), reply("2026-12-01T09:00:00Z", staff)];

    expect(cell(ticketFacts(openTicket, comments, true, now, fmt), "Menunggu")).toEqual({
      label: "Menunggu",
      value: "Balasan customer",
      detail: "· sejak F(2026-12-01T09:00:00Z)",
    });
    expect(cell(ticketFacts(openTicket, comments, false, now, fmt), "Menunggu")).toEqual({
      label: "Menunggu",
      value: "Balasan Anda",
      detail: "· sejak F(2026-12-01T09:00:00Z)",
    });
  });

  it("a Viriya reply marked 'masih kami kerjakan' keeps the wait on Viriya (SLA dua arah)", () => {
    const comments = [reply("2026-11-21T09:20:00Z", customer), { ...reply("2026-12-01T09:00:00Z", staff), sla_hold: true }];

    expect(cell(ticketFacts(openTicket, comments, true, now, fmt), "Menunggu")).toEqual({
      label: "Menunggu",
      value: "Viriya (masih dikerjakan)",
      detail: "· sejak F(2026-12-01T09:00:00Z)",
    });
    expect(cell(ticketFacts(openTicket, comments, false, now, fmt), "Menunggu")?.value).toBe("Balasan Viriya");
  });

  it("an internal note does not change who is waiting or the first response", () => {
    const comments = [reply("2026-11-28T16:40:00Z", customer), reply("2026-12-01T09:00:00Z", staff, true)];
    const facts = ticketFacts(openTicket, comments, true, now, fmt);
    expect(cell(facts, "Menunggu")?.value).toBe("Balasan Viriya");
    expect(cell(facts, "Respons pertama")).toEqual({ label: "Respons pertama", value: "belum ada", empty: true });
  });

  it("no replies yet: waiting on Viriya since creation", () => {
    const facts = ticketFacts({ ...openTicket, attachments: null }, [], false, now, fmt);

    expect(cell(facts, "Menunggu")).toEqual({ label: "Menunggu", value: "Balasan Viriya", detail: "· sejak F(2026-11-21T09:14:00Z)" });
    expect(cell(facts, "Respons pertama")).toEqual({ label: "Respons pertama", value: "belum ada", empty: true });
    expect(cell(facts, "Percakapan")).toEqual({ label: "Percakapan", value: "belum ada pesan", empty: true });
    expect(cell(facts, "Lampiran")).toEqual({ label: "Lampiran", value: "tidak ada", empty: true });
    expect(cell(facts, "Pesan terakhir")).toEqual({ label: "Pesan terakhir", value: "belum ada", empty: true });
  });

  it("closed ticket: handling time, closer, nothing waiting", () => {
    const facts = ticketFacts(
      { status: "closed", created_at: "2026-11-18T08:30:00Z", creator_name: "Rudi Hartono", closed_at: "2026-11-20T16:02:00Z", closed_by_name: "Sari Wulandari" },
      [reply("2026-11-20T15:40:00Z", customer)],
      true,
      now,
      fmt,
    );

    expect(facts[0]).toEqual({ label: "Ditangani", value: "2 hari 7 jam" });
    expect(cell(facts, "Menunggu")).toEqual({ label: "Menunggu", value: "tidak ada", empty: true });
    expect(cell(facts, "Ditutup")).toEqual({ label: "Ditutup", value: "F(2026-11-20T16:02:00Z)", detail: "· Sari Wulandari" });
  });

  it("legacy 'close' status without closed_at is closed, without a length", () => {
    const facts = ticketFacts({ status: "close", created_at: "2026-01-01T00:00:00Z", closed_by_name: "Andi Pratama" }, [], true, now, fmt);

    expect(facts[0]).toEqual({ label: "Ditangani", value: "tidak tercatat", empty: true });
    expect(cell(facts, "Ditutup")).toEqual({ label: "Ditutup", value: "tidak tercatat", detail: "· Andi Pratama", empty: true });
    expect(cell(facts, "Menunggu")).toEqual({ label: "Menunggu", value: "tidak ada", empty: true });
  });

  it("closed ticket with unknown closer has no detail", () => {
    const facts = ticketFacts(
      { status: "Closed", created_at: "2026-11-09T08:30:00Z", closed_at: "2026-11-09T09:00:00Z", closed_by_name: null },
      [],
      true,
      now,
      fmt,
    );
    expect(cell(facts, "Ditutup")).toEqual({ label: "Ditutup", value: "F(2026-11-09T09:00:00Z)" });
    expect(facts[0]).toEqual({ label: "Ditangani", value: "30 menit" });
  });

  it("reopened ticket is open again", () => {
    const facts = ticketFacts({ ...openTicket, closed_at: null, closed_by_name: null }, [], true, now, fmt);
    expect(facts[0]).toEqual({ label: "Terbuka", value: "10 hari 1 jam" });
    expect(cell(facts, "Ditutup")).toEqual({ label: "Ditutup", value: "belum", empty: true });
  });

  it("other statuses count as open (the status itself is in the badge next to the title)", () => {
    const facts = ticketFacts({ ...openTicket, status: "in_progress" }, [], true, now, fmt);
    expect(facts[0]).toEqual({ label: "Terbuka", value: "10 hari 1 jam" });
  });

  it("labels the origin of the last message for staff and customers", () => {
    const last = (comments: CommentFactInput[], staffView: boolean) =>
      cell(ticketFacts(openTicket, comments, staffView, now, fmt), "Pesan terakhir")?.value;

    expect(last([reply("2026-12-01T10:35:00Z", staff)], true)).toBe("Andi Pratama (Viriya)");
    expect(last([reply("2026-12-01T10:35:00Z", staff)], false)).toBe("Andi Pratama (Viriya)");
    expect(last([reply("2026-12-01T10:35:00Z", customer)], true)).toBe("Hendra Gunawan (customer)");
    expect(last([reply("2026-12-01T10:35:00Z", customer)], false)).toBe("Hendra Gunawan");
  });

  it("names a deleted sender 'Pengguna' and treats it as a customer", () => {
    const facts = ticketFacts(openTicket, [reply("2026-12-01T10:35:00Z", null)], false, now, fmt);
    expect(cell(facts, "Pesan terakhir")).toEqual({ label: "Pesan terakhir", value: "Pengguna", detail: "· 5 menit lalu" });
    expect(cell(facts, "Menunggu")?.value).toBe("Balasan Viriya");
  });
});

describe("lib/ticket-facts formatSize", () => {
  it.each([
    [500, "1 KB"],
    [655_360, "640 KB"],
    [1_048_575, "1,0 MB"],
    [1_048_576, "1,0 MB"],
    [9_479_127, "9,0 MB"],
    [15_938_355, "15,2 MB"],
  ])("%d byte → %s", (bytes, text) => {
    expect(formatSize(bytes)).toBe(text);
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

describe("lib/ticket-facts shortDateTime", () => {
  const ref = new Date(2026, 11, 8, 15, 0);

  it("drops the year inside the current year", () => {
    expect(shortDateTime(new Date(2026, 11, 8, 13, 32).toISOString(), ref)).toBe("8 Des, 13.32");
    expect(shortDateTime(new Date(2026, 0, 5, 9, 5).toISOString(), ref)).toBe("5 Jan, 09.05");
  });

  it("keeps the year for other years", () => {
    expect(shortDateTime(new Date(2025, 10, 21, 8, 30).toISOString(), ref)).toBe("21 Nov 2025, 08.30");
  });

  it("returns a dash for an empty value", () => {
    expect(shortDateTime("", ref)).toBe("–");
  });
});

describe("lib/ticket-facts tiket internal (pelapor ↔ tim tujuan)", () => {
  const andi = { id: 5, name: "Andi Engineer", master_role: "viriyastaff", master_role_id: 2 };
  const rafi = { id: 8, name: "Rafi RND", master_role: "viriyastaff", master_role_id: 2 };
  const ticket: TicketFactInput = { ...openTicket, internal: { reporterId: 5, teamName: "Tim RND Uji" } };
  const r = (at: string, u: typeof andi) => ({ ...reply(at, u), user_id: u.id });

  it("menunggu balasan pelapor setelah tim tujuan membalas", () => {
    const f = ticketFacts(ticket, [r("2026-11-21T09:20:00Z", andi), r("2026-11-21T10:00:00Z", rafi)], true, now, fmt);
    expect(cell(f, "Menunggu")?.value).toBe("Balasan pelapor");
    expect(cell(f, "Pesan terakhir")?.value).toBe("Rafi RND (Tim RND Uji)");
    expect(cell(f, "Respons pertama")?.value).toBe(formatDuration(46 * MIN));
  });

  it("menunggu tim tujuan bila pelapor yang terakhir / belum ada balasan", () => {
    const f = ticketFacts(ticket, [r("2026-11-21T10:00:00Z", rafi), r("2026-11-21T11:00:00Z", andi)], true, now, fmt);
    expect(cell(f, "Menunggu")?.value).toBe("Balasan Tim RND Uji");
    expect(cell(f, "Pesan terakhir")?.value).toBe("Andi Engineer (pelapor)");
    expect(cell(ticketFacts(ticket, [], true, now, fmt), "Menunggu")?.value).toBe("Balasan Tim RND Uji");
  });

  it("balasan pelapor bukan respons pertama", () => {
    const f = ticketFacts(ticket, [r("2026-11-21T09:20:00Z", andi)], true, now, fmt);
    expect(cell(f, "Respons pertama")?.value).toBe("belum ada");
  });
});

describe("lib/ticket-facts jam pengerjaan (kotak pertama)", () => {
  const closedTicket: TicketFactInput = { status: "closed", created_at: "2026-11-30T08:00:00Z", closed_at: "2026-11-30T08:07:00Z" };
  const work = { minutes: 210 };
  const first = (ticket: TicketFactInput, staffView: boolean, canSet?: boolean) => ticketFacts(ticket, [], staffView, now, fmt, canSet)[0];

  it("tiket tertutup yang terisi: nilai manual, angka asli tetap disebut, tanpa tombol", () => {
    expect(first({ ...closedTicket, work }, true, true)).toEqual({
      label: "Ditangani",
      value: "3 jam 30 menit",
      detail: "· diisi manual",
      note: "Tercatat di tiket: 7 menit.",
    });
  });

  it("tiket tertutup yang tidak terisi: persis seperti sebelumnya", () => {
    expect(first({ ...closedTicket, work: null }, true, true)).toEqual({ label: "Ditangani", value: "7 menit" });
  });

  it("tiket lama tanpa waktu tutup: nilai manual tanpa keterangan angka asli", () => {
    expect(first({ status: "close", created_at: "2026-01-01T00:00:00Z", work }, true)).toEqual({
      label: "Ditangani",
      value: "3 jam 30 menit",
      detail: "· diisi manual",
    });
  });

  it("tiket terbuka, boleh mengisi, belum diisi: ajakan mengisi", () => {
    expect(first(openTicket, true, true)).toEqual({
      label: "Terbuka",
      value: "10 hari 1 jam",
      note: "Dikerjakan di luar tiket?",
      action: "isi",
    });
  });

  it("tiket terbuka yang sudah diisi: Ubah hanya bagi yang boleh", () => {
    const filled = {
      label: "Terbuka",
      value: "10 hari 1 jam",
      note: "Jam pengerjaan: 3 jam 30 menit, dipakai setelah tiket ditutup.",
    };
    expect(first({ ...openTicket, work }, true, true)).toEqual({ ...filled, action: "ubah" });
    expect(first({ ...openTicket, work }, true, false)).toEqual(filled);
  });

  it("tiket terbuka, tidak boleh mengisi, belum diisi: seperti sebelumnya", () => {
    expect(first(openTicket, true)).toEqual({ label: "Terbuka", value: "10 hari 1 jam" });
  });

  it("customer tidak mendapat apa pun, walau datanya bocor", () => {
    expect(first({ ...closedTicket, work }, false, true)).toEqual({ label: "Ditangani", value: "7 menit" });
    expect(first({ ...openTicket, work }, false, true)).toEqual({ label: "Terbuka", value: "10 hari 1 jam" });
  });
});
