import { describe, it, expect, vi, beforeEach } from "vitest";
import { apiFetch, apiUpload, downloadWithAuth, filenameFromDisposition, API_BASE, ApiError } from "./api";

function mockFetch(
  resolved: Partial<{
    ok: boolean;
    status: number;
    json: () => Promise<unknown>;
    blob: () => Promise<Blob>;
  }>
) {
  const fn = vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({}),
    blob: async () => new Blob(["x"]),
    ...resolved,
  });
  global.fetch = fn as unknown as typeof fetch;
  return fn;
}

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  // wipe any cookies jsdom carries between tests
  document.cookie
    .split(";")
    .forEach((c) => {
      const name = c.split("=")[0].trim();
      if (name) document.cookie = `${name}=;expires=Thu, 01 Jan 1970 00:00:00 GMT`;
    });
});

describe("lib/api API_BASE", () => {
  it("ends with /api", () => {
    expect(API_BASE.endsWith("/api")).toBe(true);
  });
});

describe("lib/api apiFetch", () => {
  it("GET returns parsed json and hits API_BASE + path", async () => {
    const fetchMock = mockFetch({ json: async () => ({ hello: "world" }) });

    const res = await apiFetch<{ hello: string }>("/ping");

    expect(res).toEqual({ hello: "world" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${API_BASE}/ping`);
    expect(init.method).toBe("GET");
    // no token set -> no Authorization header
    expect((init.headers as Headers).has("Authorization")).toBe(false);
  });

  it("sets Authorization header from localStorage kosalla_token", async () => {
    localStorage.setItem("kosalla_token", "tok-123");
    const fetchMock = mockFetch({ json: async () => ({}) });

    await apiFetch("/me");

    const [, init] = fetchMock.mock.calls[0];
    const headers = init.headers as Headers;
    expect(headers.get("Authorization")).toBe("Bearer tok-123");
    expect(headers.get("Accept")).toBe("application/json");
  });

  it("sets Content-Type application/json for a non-FormData body", async () => {
    const fetchMock = mockFetch({ json: async () => ({}) });

    await apiFetch("/things", {
      method: "POST",
      body: JSON.stringify({ a: 1 }),
    });

    const [, init] = fetchMock.mock.calls[0];
    const headers = init.headers as Headers;
    expect(headers.get("Content-Type")).toBe("application/json");
    expect(init.method).toBe("POST");
  });

  it("throws the server message on a non-ok response", async () => {
    mockFetch({ ok: false, status: 500, json: async () => ({ message: "Boom" }) });

    await expect(apiFetch("/oops")).rejects.toThrow("Boom");
  });

  it("attaches status and field errors to the thrown error (revisi F2)", async () => {
    mockFetch({ ok: false, status: 422, json: async () => ({ message: "Isian salah.", errors: { name: ["Wajib."] } }) });

    const err = (await apiFetch("/x").catch((e) => e)) as Error & { status?: number; errors?: Record<string, string[]> };
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toBe("Isian salah.");
    expect(err.status).toBe(422);
    expect(err.errors?.name[0]).toBe("Wajib.");
  });

  it("throws a plain status message when the error body has no message", async () => {
    mockFetch({
      ok: false,
      status: 418,
      json: async () => {
        throw new Error("not json");
      },
    });

    await expect(apiFetch("/teapot")).rejects.toThrow("Permintaan gagal (kode 418). Coba lagi.");
  });

  it("returns undefined on 204 without calling json()", async () => {
    const json = vi.fn(async () => ({ shouldNot: "beCalled" }));
    mockFetch({ status: 204, json });

    const res = await apiFetch("/no-content");

    expect(res).toBeUndefined();
    expect(json).not.toHaveBeenCalled();
  });
});

describe("lib/api apiUpload", () => {
  it("POSTs FormData without a Content-Type header", async () => {
    localStorage.setItem("kosalla_token", "tok-upload");
    const fetchMock = mockFetch({ json: async () => ({ id: 9 }) });

    const fd = new FormData();
    fd.append("file", new Blob(["data"]), "a.txt");

    const res = await apiUpload<{ id: number }>("/upload", fd);

    expect(res).toEqual({ id: 9 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${API_BASE}/upload`);
    expect(init.method).toBe("POST");
    expect(init.body).toBe(fd);
    const headers = init.headers as Headers;
    expect(headers.has("Content-Type")).toBe(false);
    expect(headers.get("Authorization")).toBe("Bearer tok-upload");
  });

  it("throws the server message on a non-ok upload", async () => {
    mockFetch({ ok: false, status: 422, json: async () => ({ message: "Bad file" }) });

    await expect(apiUpload("/upload", new FormData())).rejects.toThrow("Bad file");
  });

  it("error membawa status dan body JSON server (mis. missing_upload_ids)", async () => {
    const body = { message: "Lampiran tidak ditemukan", missing_upload_ids: [7] };
    mockFetch({ ok: false, status: 422, json: async () => body });

    const err = (await apiUpload("/upload", new FormData()).catch((e) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toBe("Lampiran tidak ditemukan");
    expect(err.status).toBe(422);
    expect(err.data).toEqual(body);
  });
});

describe("lib/api downloadWithAuth", () => {
  it("throws on a non-ok response", async () => {
    mockFetch({ ok: false, status: 403 });

    await expect(downloadWithAuth("https://x/file")).rejects.toThrow(
      "Anda tidak punya akses untuk tindakan ini."
    );
  });

  it("triggers a blob download on the happy path", async () => {
    const createObjectURL = vi.fn(() => "blob:x");
    const revokeObjectURL = vi.fn();
    URL.createObjectURL = createObjectURL as unknown as typeof URL.createObjectURL;
    URL.revokeObjectURL = revokeObjectURL as unknown as typeof URL.revokeObjectURL;

    localStorage.setItem("kosalla_token", "dl-tok");
    const fetchMock = mockFetch({ blob: async () => new Blob(["x"]) });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    await downloadWithAuth("https://x/report.csv", "report.csv");

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://x/report.csv");
    expect((init.headers as Record<string, string>).Authorization).toBe(
      "Bearer dl-tok"
    );
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:x");
    expect(clickSpy).toHaveBeenCalledTimes(1);
    // anchor should be cleaned up after click
    expect(document.querySelector("a[download]")).toBeNull();
  });
});

describe("lib/api filenameFromDisposition", () => {
  it("reads the server file name", () => {
    expect(filenameFromDisposition("attachment; filename=log-error-K7F2Q9.txt")).toBe("log-error-K7F2Q9.txt");
    expect(filenameFromDisposition('attachment; filename="laravel-2026-12-08.log"')).toBe("laravel-2026-12-08.log");
    expect(filenameFromDisposition(null)).toBeNull();
  });
});

describe("apiFetch dan preflight", () => {
  it("tidak memakai no-store, supaya browser boleh mengingat preflight; API sendiri yang melarang penyimpanan", async () => {
    const fn = mockFetch({});
    await apiFetch("/portal/tickets");
    expect(fn.mock.calls[0][1].cache).toBe("default");
  });
});
