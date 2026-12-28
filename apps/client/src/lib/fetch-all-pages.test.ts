import { beforeEach, describe, expect, it, vi } from "vitest";

const apiFetch = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ apiFetch }));

import { fetchAllPages } from "./fetch-all-pages";

type Row = { id: number };
/** Server tiruan: `pages[i]` = isi halaman ke-(i+1), berbentuk paginator Laravel. */
function server(pages: Row[][], bungkus: (p: unknown) => unknown = (p) => p) {
  const total = pages.flat().length;
  apiFetch.mockImplementation(async (path: string) => {
    const page = Number(new URLSearchParams(path.split("?")[1]).get("page"));
    return bungkus({ data: pages[page - 1], current_page: page, last_page: pages.length, total });
  });
}
const dipanggil = () => apiFetch.mock.calls.map((c) => c[0]);

beforeEach(() => {
  apiFetch.mockReset();
});

describe("fetchAllPages", () => {
  it("satu halaman: satu permintaan", async () => {
    server([[{ id: 1 }, { id: 2 }]]);
    const rows = await fetchAllPages<Row>("/admin/x");
    expect(rows).toEqual([{ id: 1 }, { id: 2 }]);
    expect(rows.truncated).toBeUndefined();
    expect(dipanggil()).toEqual(["/admin/x?page=1"]);
  });

  it("tiga halaman: digabung berurutan, parameter query yang ada tetap ikut", async () => {
    server([[{ id: 1 }], [{ id: 2 }], [{ id: 3 }]]);
    expect(await fetchAllPages<Row>("/admin/x?search=a+b&role=custstaff")).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }]);
    expect(dipanggil()).toEqual([1, 2, 3].map((n) => `/admin/x?search=a+b&role=custstaff&page=${n}`));
  });

  it("paginator yang dibungkus { data: paginator } (kontrak)", async () => {
    server([[{ id: 1 }], [{ id: 2 }]], (p) => ({ data: p }));
    expect(await fetchAllPages<Row>("/admin/contracts")).toEqual([{ id: 1 }, { id: 2 }]);
  });

  it("larik biasa dan { data: larik } tanpa halaman: satu permintaan", async () => {
    apiFetch.mockResolvedValueOnce([{ id: 1 }]).mockResolvedValueOnce({ data: [{ id: 2 }] });
    expect(await fetchAllPages<Row>("/admin/x")).toEqual([{ id: 1 }]);
    expect(await fetchAllPages<Row>("/admin/x")).toEqual([{ id: 2 }]);
    expect(apiFetch).toHaveBeenCalledTimes(2);
  });

  it("gagal di halaman ke-2: melempar galatnya, bukan data sebagian", async () => {
    apiFetch
      .mockResolvedValueOnce({ data: [{ id: 1 }], current_page: 1, last_page: 3 })
      .mockRejectedValueOnce(new Error("Server sedang bermasalah."));
    await expect(fetchAllPages("/admin/x")).rejects.toThrow("Server sedang bermasalah.");
    expect(apiFetch).toHaveBeenCalledTimes(2);
  });

  it("melewati maxPages: berhenti, mengembalikan yang sudah ada, dan ditandai", async () => {
    server([[{ id: 1 }], [{ id: 2 }], [{ id: 3 }]]);
    const rows = await fetchAllPages<Row>("/admin/x", { maxPages: 2 });
    expect([...rows]).toEqual([{ id: 1 }, { id: 2 }]);
    expect([rows.truncated, rows.total]).toEqual([true, 3]);
    expect(apiFetch).toHaveBeenCalledTimes(2);
  });

  it("tepat maxPages: tidak ditandai; batas bawaan 20 halaman", async () => {
    server([[{ id: 1 }], [{ id: 2 }]]);
    expect((await fetchAllPages<Row>("/admin/x", { maxPages: 2 })).truncated).toBeUndefined();

    server(Array.from({ length: 21 }, (_, i) => [{ id: i + 1 }]));
    const rows = await fetchAllPages<Row>("/admin/x");
    expect([rows.length, rows.truncated]).toEqual([20, true]);
  });

  it("baris yang bergeser ke halaman berikutnya selama dimuat tidak tampil dua kali", async () => {
    server([[{ id: 3 }, { id: 2 }], [{ id: 2 }, { id: 1 }]]);
    expect(await fetchAllPages<Row>("/admin/x")).toEqual([{ id: 3 }, { id: 2 }, { id: 1 }]);
  });
});
