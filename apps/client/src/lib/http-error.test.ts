import { afterEach, describe, expect, it, vi } from "vitest";
import { NETWORK_ERROR, SERVER_ERROR, fetchOrExplain, httpErrorMessage } from "./http-error";

describe("httpErrorMessage", () => {
  it("prefers the server message", () => {
    expect(httpErrorMessage(422, { message: "Nomor kontrak wajib diisi." })).toBe("Nomor kontrak wajib diisi.");
  });

  it("falls back to a plain message per status", () => {
    expect(httpErrorMessage(403)).toBe("Anda tidak punya akses untuk tindakan ini.");
    expect(httpErrorMessage(404, { message: "  " })).toBe("Data tidak ditemukan atau sudah dihapus.");
    expect(httpErrorMessage(413, null)).toBe("Ukuran kiriman melebihi batas server. Perkecil file lalu coba lagi.");
    expect(httpErrorMessage(502)).toBe(SERVER_ERROR);
    expect(httpErrorMessage(418)).toBe("Permintaan gagal (kode 418). Coba lagi.");
  });
});

describe("fetchOrExplain", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("explains a network failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(fetchOrExplain("/x")).rejects.toThrow(NETWORK_ERROR);
  });

  it("passes an abort through unchanged", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new DOMException("aborted", "AbortError")));
    await expect(fetchOrExplain("/x")).rejects.toMatchObject({ name: "AbortError" });
  });

  it("returns the response otherwise", async () => {
    const res = { ok: true } as Response;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(res));
    await expect(fetchOrExplain("/x")).resolves.toBe(res);
  });
});
