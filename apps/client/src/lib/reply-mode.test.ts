import { describe, it, expect } from "vitest";
import { replyMode } from "./reply-mode";

describe("replyMode", () => {
  it("customer & catatan internal: satu tombol", () => {
    expect(replyMode({ staff: false, noteTab: false, internalTicket: false, countsAsHold: false })).toBe("plain");
    expect(replyMode({ staff: true, noteTab: true, internalTicket: false, countsAsHold: false })).toBe("plain");
  });

  it("PIC/TL di tiket customer: pilihan kabar sementara / jawaban", () => {
    expect(replyMode({ staff: true, noteTab: false, internalTicket: false, countsAsHold: false })).toBe("choice");
    expect(replyMode({ staff: true, noteTab: false, internalTicket: false, countsAsHold: true })).toBe("auto-hold");
  });

  it("tiket internal (tanpa SLA): tidak ada kabar sementara", () => {
    expect(replyMode({ staff: true, noteTab: false, internalTicket: true, countsAsHold: false })).toBe("plain");
    expect(replyMode({ staff: true, noteTab: false, internalTicket: true, countsAsHold: true })).toBe("plain");
  });
});
