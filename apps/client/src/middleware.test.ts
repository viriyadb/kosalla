import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "./middleware";

const visit = (path: string) =>
  middleware(new NextRequest(`http://localhost:3000${path}`, { headers: { cookie: "kosalla_token=tok" } }));

afterEach(() => vi.unstubAllGlobals());

describe("middleware: sesi ditolak saat halaman dimuat", () => {
  it("akun dinonaktifkan → login dengan alasan, supaya pesannya tampil", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ message: "Akun Anda dinonaktifkan.", code: "account_inactive" }, { status: 401 })));

    const res = await visit("/portal/tickets");

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/login?reason=inactive");
    expect(res.headers.get("set-cookie")).toMatch(/kosalla_token=;/);
  });

  it("sesi berakhir biasa → login lalu kembali ke halaman semula", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ message: "Sesi Anda sudah berakhir." }, { status: 401 })));

    const res = await visit("/portal/tickets");

    expect(res.headers.get("location")).toBe("http://localhost:3000/login?next=%2Fportal%2Ftickets");
  });

  it("server tidak terjangkau → login biasa, tanpa galat 500", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("putus"); }));

    const res = await visit("/portal");

    expect(res.headers.get("location")).toBe("http://localhost:3000/login?next=%2Fportal");
  });
});
