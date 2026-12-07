import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

vi.mock("@/lib/uploads", async (importOriginal) => {
  const orig = await importOriginal<typeof import("@/lib/uploads")>();
  return { ...orig, uploadPendingFile: vi.fn(), deletePendingUpload: vi.fn(), discardPendingUploads: vi.fn() };
});

import {
  uploadPendingFile,
  deletePendingUpload,
  discardPendingUploads,
  UploadError,
  type PendingUpload,
} from "@/lib/uploads";
import { useUploadQueue } from "./useUploadQueue";

type Call = {
  file: File;
  onProgress: (loaded: number) => void;
  resolve: (u: PendingUpload) => void;
  reject: (e: unknown) => void;
  abort: ReturnType<typeof vi.fn>;
};

let calls: Call[] = [];

function fileOf(name: string, bytes: number): File {
  const f = new File(["x"], name);
  Object.defineProperty(f, "size", { value: bytes });
  return f;
}

beforeEach(() => {
  calls = [];
  vi.mocked(deletePendingUpload).mockReset().mockResolvedValue(undefined);
  vi.mocked(discardPendingUploads).mockReset();
  vi.mocked(uploadPendingFile).mockReset().mockImplementation((file, onProgress) => {
    let resolve!: (u: PendingUpload) => void;
    let reject!: (e: unknown) => void;
    const promise = new Promise<PendingUpload>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    const abort = vi.fn(() => reject(new UploadError("aborted", "Upload dibatalkan.")));
    calls.push({ file, onProgress, resolve, reject, abort });
    return { promise, abort };
  });
});

const up = (id: number, name: string, size: number): PendingUpload => ({
  id,
  original_name: name,
  size,
  mime_type: null,
});

async function flush() {
  await act(async () => {
    await Promise.resolve();
  });
}

describe("useUploadQueue", () => {
  it("mengunggah satu file sekali jalan, berurutan", async () => {
    const { result } = renderHook(() => useUploadQueue());

    act(() => result.current.add([fileOf("a.zip", 1000), fileOf("b.png", 500)]));

    expect(calls).toHaveLength(1);
    expect(result.current.items.map((i) => i.status)).toEqual(["up", "queue"]);
    expect(result.current.ready).toBe(false);
    expect(result.current.pending).toBe(2);

    act(() => calls[0].onProgress(400));
    expect(result.current.items[0].loaded).toBe(400);

    calls[0].resolve(up(11, "a.zip", 1000));
    await flush();

    expect(calls).toHaveLength(2);
    expect(calls[1].file.name).toBe("b.png");
    expect(result.current.items.map((i) => i.status)).toEqual(["done", "up"]);

    calls[1].resolve(up(12, "b.png", 500));
    await flush();

    expect(result.current.items.map((i) => i.status)).toEqual(["done", "done"]);
    expect(result.current.uploadIds).toEqual([11, 12]);
    expect(result.current.ready).toBe(true);
  });

  it("menolak file tidak valid tanpa mengunggah", () => {
    const { result } = renderHook(() => useUploadQueue());

    act(() => result.current.add([fileOf("installer.exe", 10), fileOf("ok.pdf", 10)]));

    expect(result.current.reject).toBe("installer.exe tidak dilampirkan: jenis file .exe tidak diizinkan.");
    expect(result.current.items.map((i) => i.file.name)).toEqual(["ok.pdf"]);
    expect(calls).toHaveLength(1);
  });

  it("batas 5 file dihitung dari daftar yang ada", () => {
    const { result } = renderHook(() => useUploadQueue());
    act(() => result.current.add([1, 2, 3, 4, 5, 6].map((n) => fileOf(`f${n}.pdf`, 10))));

    expect(result.current.items).toHaveLength(5);
    expect(result.current.reject).toBe("f6.pdf tidak dilampirkan: maksimal 5 file.");
  });

  it("Batalkan saat mengunggah: abort lalu lanjut file berikutnya", async () => {
    const { result } = renderHook(() => useUploadQueue());
    act(() => result.current.add([fileOf("a.zip", 1000), fileOf("b.png", 500)]));

    const key = result.current.items[0].key;
    act(() => result.current.cancel(key));
    await flush();

    expect(calls[0].abort).toHaveBeenCalled();
    expect(result.current.items.map((i) => i.file.name)).toEqual(["b.png"]);
    expect(result.current.items[0].status).toBe("up");
    expect(calls).toHaveLength(2);
  });

  it("Batalkan file yang menunggu tidak memanggil upload", () => {
    const { result } = renderHook(() => useUploadQueue());
    act(() => result.current.add([fileOf("a.zip", 1000), fileOf("b.png", 500)]));

    act(() => result.current.cancel(result.current.items[1].key));

    expect(result.current.items.map((i) => i.file.name)).toEqual(["a.zip"]);
    expect(calls).toHaveLength(1);
  });

  it("Hapus file yang sudah selesai menghapus di server", async () => {
    const { result } = renderHook(() => useUploadQueue());
    act(() => result.current.add([fileOf("a.zip", 1000)]));
    calls[0].resolve(up(21, "a.zip", 1000));
    await flush();

    act(() => result.current.cancel(result.current.items[0].key));

    expect(deletePendingUpload).toHaveBeenCalledWith(21);
    expect(result.current.items).toHaveLength(0);
  });

  it("koneksi putus: file berjalan dan yang antre gagal, yang selesai aman; Coba lagi mengulang", async () => {
    const { result } = renderHook(() => useUploadQueue());
    act(() => result.current.add([fileOf("a.zip", 1000), fileOf("b.zip", 1000), fileOf("c.png", 200)]));

    calls[0].resolve(up(31, "a.zip", 1000));
    await flush();

    act(() => calls[1].onProgress(420));
    calls[1].reject(new UploadError("network", "Koneksi terputus."));
    await flush();

    const [a, b, c] = result.current.items;
    expect(a.status).toBe("done");
    expect(b.status).toBe("fail");
    expect(b.error).toBe("Koneksi terputus di 42%.");
    expect(c.status).toBe("fail");
    expect(c.error).toBe("Belum terunggah karena koneksi terputus.");
    expect(calls).toHaveLength(2);
    expect(result.current.hasFailed).toBe(true);
    expect(result.current.ready).toBe(false);

    act(() => result.current.retry(b.key));
    expect(calls).toHaveLength(3);
    expect(calls[2].file.name).toBe("b.zip");
    expect(result.current.items[1].status).toBe("up");
    expect(result.current.items[1].loaded).toBe(0);

    calls[2].resolve(up(32, "b.zip", 1000));
    await flush();
    act(() => result.current.retry(c.key));
    calls[3].resolve(up(33, "c.png", 200));
    await flush();

    // a.zip tidak diunggah ulang
    expect(calls.filter((x) => x.file.name === "a.zip")).toHaveLength(1);
    expect(result.current.uploadIds).toEqual([31, 32, 33]);
    expect(result.current.ready).toBe(true);
  });

  it("server menolak satu file: hanya file itu gagal, antrean lanjut", async () => {
    const { result } = renderHook(() => useUploadQueue());
    act(() => result.current.add([fileOf("a.pdf", 10), fileOf("b.pdf", 10)]));

    calls[0].reject(new UploadError("server", "Terlalu banyak lampiran yang belum dikirim. Kirim atau hapus dulu sebagian.", 422));
    await flush();

    expect(result.current.items[0].status).toBe("fail");
    expect(result.current.items[0].error).toBe(
      "Terlalu banyak lampiran yang belum dikirim. Kirim atau hapus dulu sebagian."
    );
    expect(result.current.items[1].status).toBe("up");
    expect(calls).toHaveLength(2);
  });

  it("clear mengosongkan tanpa menghapus di server", async () => {
    const { result } = renderHook(() => useUploadQueue());
    act(() => result.current.add([fileOf("a.pdf", 10)]));
    calls[0].resolve(up(41, "a.pdf", 10));
    await flush();

    act(() => result.current.clear());

    expect(result.current.items).toHaveLength(0);
    expect(deletePendingUpload).not.toHaveBeenCalled();
    expect(result.current.ready).toBe(true);
  });

  it("unmount membatalkan upload yang berjalan", () => {
    const { result, unmount } = renderHook(() => useUploadQueue());
    act(() => result.current.add([fileOf("a.pdf", 10)]));

    unmount();

    expect(calls[0].abort).toHaveBeenCalled();
  });

  it("unmount: lampiran selesai yang belum dikirim dihapus di server (keepalive)", async () => {
    const { result, unmount } = renderHook(() => useUploadQueue());
    act(() => result.current.add([fileOf("a.pdf", 10), fileOf("b.pdf", 10)]));
    calls[0].resolve(up(51, "a.pdf", 10));
    await flush();

    unmount();

    expect(calls[1].abort).toHaveBeenCalled();
    expect(discardPendingUploads).toHaveBeenCalledTimes(1);
    expect(discardPendingUploads).toHaveBeenCalledWith([51]);
  });

  it("pagehide: hapus di server, file jadi gagal supaya bisa diunggah ulang kalau halaman kembali", async () => {
    const { result } = renderHook(() => useUploadQueue());
    act(() => result.current.add([fileOf("a.pdf", 10), fileOf("b.pdf", 10)]));
    calls[0].resolve(up(61, "a.pdf", 10));
    await flush();

    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });

    expect(discardPendingUploads).toHaveBeenCalledWith([61]);
    expect(calls[1].abort).toHaveBeenCalled();
    expect(result.current.items.map((i) => i.status)).toEqual(["fail", "fail"]);
    expect(result.current.uploadIds).toEqual([]);
    expect(result.current.ready).toBe(false);

    act(() => result.current.retry(result.current.items[0].key));
    expect(calls).toHaveLength(3);
    expect(calls[2].file.name).toBe("a.pdf");
  });

  it("tidak menghapus setelah Kirim berhasil (clear) atau saat Kirim berjalan (hold)", async () => {
    const first = renderHook(() => useUploadQueue());
    act(() => first.result.current.add([fileOf("a.pdf", 10)]));
    calls[0].resolve(up(71, "a.pdf", 10));
    await flush();
    act(() => first.result.current.clear());
    first.unmount();

    const second = renderHook(() => useUploadQueue());
    act(() => second.result.current.add([fileOf("b.pdf", 10)]));
    calls[1].resolve(up(72, "b.pdf", 10));
    await flush();
    act(() => second.result.current.hold(true));
    second.unmount();

    expect(discardPendingUploads).not.toHaveBeenCalled();
  });

  it("hold(false) setelah Kirim gagal: unmount kembali menghapus", async () => {
    const { result, unmount } = renderHook(() => useUploadQueue());
    act(() => result.current.add([fileOf("a.pdf", 10)]));
    calls[0].resolve(up(81, "a.pdf", 10));
    await flush();
    act(() => result.current.hold(true));
    act(() => result.current.hold(false));

    unmount();

    expect(discardPendingUploads).toHaveBeenCalledWith([81]);
  });

  it("markMissing: id yang hilang di server jadi gagal, Coba lagi mengunggah ulang", async () => {
    const { result } = renderHook(() => useUploadQueue());
    act(() => result.current.add([fileOf("a.pdf", 10), fileOf("b.pdf", 10)]));
    calls[0].resolve(up(91, "a.pdf", 10));
    await flush();
    calls[1].resolve(up(92, "b.pdf", 10));
    await flush();

    act(() => result.current.markMissing([92]));

    const [a, b] = result.current.items;
    expect(a.status).toBe("done");
    expect(b.status).toBe("fail");
    expect(b.uploadId).toBeUndefined();
    expect(b.error).toBe("Lampiran sudah kedaluwarsa di server. Klik Coba lagi untuk mengunggah ulang.");
    expect(result.current.uploadIds).toEqual([91]);
    expect(result.current.ready).toBe(false);

    act(() => result.current.retry(b.key));
    expect(calls).toHaveLength(3);
    expect(calls[2].file.name).toBe("b.pdf");
    calls[2].resolve(up(93, "b.pdf", 10));
    await flush();

    expect(result.current.uploadIds).toEqual([91, 93]);
    expect(result.current.ready).toBe(true);
  });
});
