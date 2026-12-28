import { describe, expect, it } from "vitest";
import { contractDisplayStatus } from "./contract-status";

const kontrak = (over: Partial<{ status: string; start_date: string; end_date: string }> = {}) => ({
  status: "active",
  start_date: "2026-01-01T00:00:00.000000Z",
  end_date: "2026-12-31T00:00:00.000000Z",
  ...over,
});
const pada = (iso: string) => new Date(iso);

describe("contractDisplayStatus (aturan EnsureActiveContract, per tanggal UTC)", () => {
  it.each(["2026-12-31T00:30:00Z", "2026-12-31T12:00:00Z", "2026-12-31T23:30:00Z"])("hari terakhir %s masih aktif", (now) => {
    expect(contractDisplayStatus(kontrak(), pada(now))).toBe("active");
  });

  it("sehari setelah tanggal akhir: habis", () => {
    expect(contractDisplayStatus(kontrak(), pada("2027-01-01T00:01:00Z"))).toBe("expired");
  });

  it("mulai besok: belum mulai, juga bila di WIB tanggalnya sudah sama", () => {
    const c = kontrak({ start_date: "2026-06-02T00:00:00.000000Z" });
    expect(contractDisplayStatus(c, pada("2026-06-01T10:00:00Z"))).toBe("upcoming");
    expect(contractDisplayStatus(c, pada("2026-06-01T23:59:00Z"))).toBe("upcoming"); // 06.59 WIB tanggal 2
  });

  it("mulai hari ini: aktif", () => {
    const c = kontrak({ start_date: "2026-06-02T00:00:00.000000Z" });
    expect(contractDisplayStatus(c, pada("2026-06-02T00:00:00Z"))).toBe("active");
  });

  it("menerima tanggal tanpa jam", () => {
    const c = kontrak({ start_date: "2026-12-31", end_date: "2026-12-31" });
    expect(contractDisplayStatus(c, pada("2026-12-31T23:30:00Z"))).toBe("active");
  });

  it.each(["terminated", "expired"])("%s dari server tetap, apa pun tanggalnya", (status) => {
    for (const c of [kontrak({ status }), kontrak({ status, start_date: "2099-01-01", end_date: "2099-12-31" }), kontrak({ status, end_date: "2026-02-01" })]) {
      expect(contractDisplayStatus(c, pada("2026-06-01T10:00:00Z"))).toBe(status);
    }
  });
});
