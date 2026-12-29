import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import AttachmentPicker from "./AttachmentPicker";
import type { UploadItem, UploadQueue } from "@/hooks/useUploadQueue";

const MB = 1024 * 1024;

function fileOf(name: string, bytes: number): File {
  const f = new File(["x"], name);
  Object.defineProperty(f, "size", { value: bytes });
  return f;
}

function item(partial: Partial<UploadItem> & { file: File }): UploadItem {
  return {
    key: partial.file.name,
    status: "queue",
    loaded: 0,
    startedAt: null,
    lastProgressAt: null,
    ...partial,
  };
}

function queueOf(items: UploadItem[], extra: Partial<UploadQueue> = {}): UploadQueue {
  const pending = items.filter((i) => i.status === "up" || i.status === "queue").length;
  const hasFailed = items.some((i) => i.status === "fail");
  return {
    items,
    reject: "",
    add: vi.fn(),
    cancel: vi.fn(),
    retry: vi.fn(),
    clear: vi.fn(),
    hold: vi.fn(),
    markMissing: vi.fn(),
    uploadIds: [],
    pending,
    hasFailed,
    ready: pending === 0 && !hasFailed,
    ...extra,
  };
}

describe("AttachmentPicker", () => {
  it("kosong: tombol, petunjuk, dan ajakan", () => {
    render(<AttachmentPicker queue={queueOf([])} />);
    expect(screen.getByRole("button", { name: "Lampirkan file…" })).toBeTruthy();
    expect(screen.getByText("Maks 5 file · 10 MB per file · pdf, png, jpg, jpeg, doc, docx, xls, xlsx, txt, zip")).toBeTruthy();
    expect(screen.getByText("Belum ada lampiran. Upload langsung berjalan begitu file dilampirkan.")).toBeTruthy();
  });

  it("memilih file meneruskan ke queue.add", () => {
    const q = queueOf([]);
    const { container } = render(<AttachmentPicker queue={q} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const f = fileOf("a.pdf", 10);
    fireEvent.change(input, { target: { files: [f] } });
    expect(q.add).toHaveBeenCalledWith([f]);
  });

  it("baris mengunggah: persen, ukuran, sisa waktu, Batalkan", () => {
    const q = queueOf([
      item({
        file: fileOf("log-aplikasi.zip", 8.4 * MB),
        status: "up",
        loaded: 4.2 * MB,
        startedAt: 1000,
        lastProgressAt: 5000, // 4,2 MB dalam 4 detik → sisa 4 detik
      }),
    ]);
    render(<AttachmentPicker queue={q} />);

    expect(screen.getByText("Mengunggah 50% · 4,2 MB dari 8,4 MB · sisa sekitar 4 detik")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("50");

    fireEvent.click(screen.getByRole("button", { name: "Batalkan log-aplikasi.zip" }));
    expect(q.cancel).toHaveBeenCalledWith("log-aplikasi.zip");
  });

  it("baris mengunggah tanpa estimasi dan saat menunggu server", () => {
    render(
      <AttachmentPicker
        queue={queueOf([
          item({ file: fileOf("a.zip", MB), status: "up", loaded: 0, startedAt: 1000, lastProgressAt: 1000 }),
        ])}
      />
    );
    expect(screen.getByText("Mengunggah 0% · 0 KB dari 1,0 MB · menghitung sisa waktu…")).toBeTruthy();
  });

  it("baris 100% menunggu jawaban server", () => {
    render(
      <AttachmentPicker
        queue={queueOf([
          item({ file: fileOf("a.zip", MB), status: "up", loaded: MB, startedAt: 1000, lastProgressAt: 3000 }),
        ])}
      />
    );
    expect(screen.getByText("Menyelesaikan…")).toBeTruthy();
  });

  it("baris menunggu, selesai, dan gagal", () => {
    const q = queueOf([
      item({ file: fileOf("a.png", 640 * 1024), status: "queue" }),
      item({ file: fileOf("b.zip", 8.4 * MB), status: "done", loaded: 8.4 * MB, uploadId: 3 }),
      item({ file: fileOf("c.zip", MB), status: "fail", loaded: 420, error: "Koneksi terputus di 42%." }),
    ]);
    render(<AttachmentPicker queue={q} />);

    expect(screen.getByText("Menunggu giliran · 640 KB")).toBeTruthy();
    expect(screen.getByText("Terunggah · 8,4 MB")).toBeTruthy();
    expect(screen.getByText("Koneksi terputus di 42%.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Coba lagi c.zip" }));
    expect(q.retry).toHaveBeenCalledWith("c.zip");
    fireEvent.click(screen.getByRole("button", { name: "Hapus b.zip" }));
    expect(q.cancel).toHaveBeenCalledWith("b.zip");
    expect(screen.getByRole("button", { name: "Batalkan a.png" })).toBeTruthy();
  });

  it("pesan gagal saat tidak ada yang berjalan", () => {
    render(
      <AttachmentPicker
        queue={queueOf([item({ file: fileOf("c.zip", MB), status: "fail", error: "x" })])}
      />
    );
    expect(screen.getByText("Ada lampiran yang gagal. Klik Coba lagi atau Hapus sebelum mengirim.")).toBeTruthy();
  });

  it("ringkasan kalau lebih dari satu file belum selesai", () => {
    const q = queueOf([
      item({ file: fileOf("a.zip", 2 * MB), status: "up", loaded: MB, startedAt: 0, lastProgressAt: 1000 }),
      item({ file: fileOf("b.zip", 3 * MB), status: "queue" }),
    ]);
    render(<AttachmentPicker queue={q} />);
    // sisa 4 MB pada 1 MB/s
    expect(screen.getByText("Sisa 2 file · 1,0 MB dari 5,0 MB · sekitar 4 detik lagi")).toBeTruthy();
  });

  it("pesan tolak dari browser", () => {
    render(
      <AttachmentPicker
        queue={queueOf([], { reject: "installer-patch.exe tidak dilampirkan: jenis file .exe tidak diizinkan." })}
      />
    );
    expect(screen.getByText("installer-patch.exe tidak dilampirkan: jenis file .exe tidak diizinkan.")).toBeTruthy();
  });

  it("disabled menonaktifkan tombol lampirkan dan hapus", () => {
    render(
      <AttachmentPicker
        disabled
        queue={queueOf([item({ file: fileOf("b.zip", MB), status: "done", uploadId: 1 })])}
      />
    );
    expect((screen.getByRole("button", { name: "Lampirkan file…" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Hapus b.zip" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
