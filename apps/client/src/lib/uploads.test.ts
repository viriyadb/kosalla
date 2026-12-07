import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  validateAttachment,
  formatSize,
  formatRemaining,
  estimateRemainingSeconds,
  uploadPendingFile,
  deletePendingUpload,
  discardPendingUploads,
  missingUploadIds,
  UploadError,
} from "./uploads";
import { API_BASE } from "./api";

function fileOf(name: string, bytes: number): File {
  const f = new File(["x"], name);
  Object.defineProperty(f, "size", { value: bytes });
  return f;
}

const MB = 1024 * 1024;

describe("validateAttachment", () => {
  it("menerima file yang sesuai aturan", () => {
    expect(validateAttachment(fileOf("log.ZIP", 8 * MB), 0)).toBeNull();
  });

  it("menolak jenis file yang tidak diizinkan", () => {
    expect(validateAttachment(fileOf("installer-patch.exe", MB), 0)).toBe(
      "installer-patch.exe tidak dilampirkan: jenis file .exe tidak diizinkan."
    );
  });

  it("menolak file tanpa ekstensi", () => {
    expect(validateAttachment(fileOf("README", 10), 0)).toBe(
      "README tidak dilampirkan: jenis file tidak diizinkan."
    );
  });

  it("menolak file di atas 10 MB", () => {
    expect(validateAttachment(fileOf("dump-database.zip", 23 * MB), 0)).toBe(
      "dump-database.zip tidak dilampirkan: 23,0 MB, maksimal 10 MB per file."
    );
  });

  it("menerima tepat 10 MB", () => {
    expect(validateAttachment(fileOf("pas.pdf", 10 * MB), 0)).toBeNull();
  });

  it("menolak file ke-6", () => {
    expect(validateAttachment(fileOf("a.pdf", 10), 5)).toBe(
      "a.pdf tidak dilampirkan: maksimal 5 file."
    );
  });
});

describe("formatSize", () => {
  it("KB di bawah 1 MB, minimal 1 KB", () => {
    expect(formatSize(640 * 1024)).toBe("640 KB");
    expect(formatSize(12)).toBe("1 KB");
    expect(formatSize(0)).toBe("0 KB");
  });
  it("MB dengan satu angka desimal memakai koma", () => {
    expect(formatSize(8.4 * MB)).toBe("8,4 MB");
    expect(formatSize(MB)).toBe("1,0 MB");
  });
});

describe("formatRemaining", () => {
  it("detik di bawah satu menit", () => {
    expect(formatRemaining(11.2)).toBe("12 detik");
    expect(formatRemaining(0.2)).toBe("1 detik");
  });
  it("menit dibulatkan ke atas", () => {
    expect(formatRemaining(60)).toBe("1 menit");
    expect(formatRemaining(61)).toBe("2 menit");
  });
});

describe("estimateRemainingSeconds", () => {
  it("null kalau data belum cukup", () => {
    expect(estimateRemainingSeconds(0, 100, 5000)).toBeNull();
    expect(estimateRemainingSeconds(50, 100, 400)).toBeNull();
  });
  it("dari kecepatan rata-rata", () => {
    // 2 MB dalam 2 detik = 1 MB/s, sisa 6 MB = 6 detik
    expect(estimateRemainingSeconds(2 * MB, 8 * MB, 2000)).toBeCloseTo(6);
  });
});

// ---- XHR palsu ----
type Listener = ((ev: unknown) => void) | null;

class FakeXHR {
  static last: FakeXHR | null = null;
  method = "";
  url = "";
  headers: Record<string, string> = {};
  withCredentials = false;
  body: unknown = null;
  status = 0;
  responseText = "";
  aborted = false;
  upload: { onprogress: Listener } = { onprogress: null };
  onload: Listener = null;
  onerror: Listener = null;
  onabort: Listener = null;
  ontimeout: Listener = null;
  constructor() {
    FakeXHR.last = this;
  }
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(k: string, v: string) {
    this.headers[k] = v;
  }
  send(body: unknown) {
    this.body = body;
  }
  abort() {
    this.aborted = true;
    this.onabort?.({});
  }
  // helpers
  progress(loaded: number, total: number) {
    this.upload.onprogress?.({ lengthComputable: true, loaded, total });
  }
  respond(status: number, json: unknown) {
    this.status = status;
    this.responseText = JSON.stringify(json);
    this.onload?.({});
  }
}

describe("uploadPendingFile", () => {
  const RealXHR = globalThis.XMLHttpRequest;

  beforeEach(() => {
    localStorage.clear();
    FakeXHR.last = null;
    globalThis.XMLHttpRequest = FakeXHR as unknown as typeof XMLHttpRequest;
  });
  afterEach(() => {
    globalThis.XMLHttpRequest = RealXHR;
  });

  it("POST ke /uploads dengan token dan field file", async () => {
    localStorage.setItem("kosalla_token", "tok123");
    const f = fileOf("log.zip", 1000);
    const { promise } = uploadPendingFile(f, () => {});
    const xhr = FakeXHR.last!;
    expect(xhr.method).toBe("POST");
    expect(xhr.url).toBe(`${API_BASE}/uploads`);
    expect(xhr.headers.Authorization).toBe("Bearer tok123");
    expect(xhr.headers.Accept).toBe("application/json");
    expect(xhr.withCredentials).toBe(true);
    expect((xhr.body as FormData).get("file")).toBeInstanceOf(File);

    xhr.respond(201, { upload: { id: 7, original_name: "log.zip", size: 1000, mime_type: "application/zip" } });
    await expect(promise).resolves.toEqual({ id: 7, original_name: "log.zip", size: 1000, mime_type: "application/zip" });
  });

  it("progres dipetakan ke ukuran file", () => {
    const onProgress = vi.fn();
    uploadPendingFile(fileOf("a.pdf", 1000), onProgress);
    // body multipart sedikit lebih besar dari file
    FakeXHR.last!.progress(600, 1200);
    expect(onProgress).toHaveBeenLastCalledWith(500);
    FakeXHR.last!.progress(1200, 1200);
    expect(onProgress).toHaveBeenLastCalledWith(1000);
  });

  it("status gagal dari server memakai pesan server", async () => {
    const { promise } = uploadPendingFile(fileOf("a.pdf", 10), () => {});
    FakeXHR.last!.respond(422, { message: "Terlalu banyak lampiran yang belum dikirim. Kirim atau hapus dulu sebagian." });
    await expect(promise).rejects.toMatchObject({
      kind: "server",
      status: 422,
      message: "Terlalu banyak lampiran yang belum dikirim. Kirim atau hapus dulu sebagian.",
    });
  });

  it("status gagal tanpa pesan", async () => {
    const { promise } = uploadPendingFile(fileOf("a.pdf", 10), () => {});
    const xhr = FakeXHR.last!;
    xhr.status = 500;
    xhr.responseText = "<html>";
    xhr.onload?.({});
    await expect(promise).rejects.toMatchObject({ kind: "server", message: "Upload gagal (status 500)." });
  });

  it("koneksi putus → network", async () => {
    const { promise } = uploadPendingFile(fileOf("a.pdf", 10), () => {});
    FakeXHR.last!.onerror?.({});
    const err = await promise.catch((e) => e);
    expect(err).toBeInstanceOf(UploadError);
    expect(err.kind).toBe("network");
  });

  it("abort → aborted", async () => {
    const { promise, abort } = uploadPendingFile(fileOf("a.pdf", 10), () => {});
    abort();
    expect(FakeXHR.last!.aborted).toBe(true);
    await expect(promise).rejects.toMatchObject({ kind: "aborted" });
  });
});

describe("deletePendingUpload", () => {
  it("DELETE /uploads/{id}", async () => {
    const fn = vi.fn().mockResolvedValue({ ok: true, status: 204, json: async () => ({}) });
    global.fetch = fn as unknown as typeof fetch;
    await deletePendingUpload(9);
    expect(fn.mock.calls[0][0]).toBe(`${API_BASE}/uploads/9`);
    expect(fn.mock.calls[0][1].method).toBe("DELETE");
  });

  it("menelan error", async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error("offline")) as unknown as typeof fetch;
    await expect(deletePendingUpload(9)).resolves.toBeUndefined();
  });
});

describe("discardPendingUploads", () => {
  beforeEach(() => localStorage.clear());

  it("DELETE keepalive per id dengan token (tetap terkirim walau halaman ditutup)", () => {
    localStorage.setItem("kosalla_token", "tok9");
    const fn = vi.fn().mockResolvedValue({ ok: true, status: 204 });
    global.fetch = fn as unknown as typeof fetch;

    discardPendingUploads([3, 4]);

    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn.mock.calls.map((c) => c[0])).toEqual([`${API_BASE}/uploads/3`, `${API_BASE}/uploads/4`]);
    const init = fn.mock.calls[0][1];
    expect(init.method).toBe("DELETE");
    expect(init.keepalive).toBe(true);
    expect(init.credentials).toBe("include");
    expect(init.headers.Authorization).toBe("Bearer tok9");
    expect(init.headers.Accept).toBe("application/json");
  });

  it("tanpa id tidak memanggil fetch", () => {
    const fn = vi.fn();
    global.fetch = fn as unknown as typeof fetch;
    discardPendingUploads([]);
    expect(fn).not.toHaveBeenCalled();
  });

  it("menelan error (sinkron maupun async)", () => {
    global.fetch = vi.fn(() => {
      throw new TypeError("keepalive tidak didukung");
    }) as unknown as typeof fetch;
    expect(() => discardPendingUploads([1])).not.toThrow();

    global.fetch = vi.fn().mockRejectedValue(new Error("offline")) as unknown as typeof fetch;
    expect(() => discardPendingUploads([1])).not.toThrow();
  });
});

describe("missingUploadIds", () => {
  it("membaca missing_upload_ids dari body 422", () => {
    expect(missingUploadIds({ message: "x", missing_upload_ids: [5, "6", 7] })).toEqual([5, 6, 7]);
  });

  it("kosong kalau tidak ada / bentuk lain", () => {
    expect(missingUploadIds(null)).toEqual([]);
    expect(missingUploadIds("teks")).toEqual([]);
    expect(missingUploadIds({ message: "x" })).toEqual([]);
    expect(missingUploadIds({ missing_upload_ids: "1" })).toEqual([]);
    expect(missingUploadIds({ missing_upload_ids: ["a", null] })).toEqual([]);
  });
});
