"use client";

// Antrean unggah lampiran (fitur 8 Persentase upload).
// File diunggah begitu dipilih, satu file sekali jalan. Kirim baru aktif kalau
// semua lampiran selesai (`ready`), lalu halaman mengirim `uploadIds`.

import { useEffect, useMemo, useState } from "react";
import {
  deletePendingUpload,
  discardPendingUploads,
  uploadPendingFile,
  validateAttachment,
  UploadError,
} from "@/lib/uploads";

export type UploadStatus = "queue" | "up" | "done" | "fail";

export type UploadItem = {
  key: string;
  file: File;
  status: UploadStatus;
  /** Byte terunggah (dipetakan ke ukuran file). */
  loaded: number;
  /** Waktu mulai upload percobaan terakhir (ms). */
  startedAt: number | null;
  /** Waktu event progres terakhir (ms), untuk estimasi sisa waktu tanpa Date.now() saat render. */
  lastProgressAt: number | null;
  uploadId?: number;
  error?: string;
};

export type UploadQueue = {
  items: UploadItem[];
  /** Pesan tolak terakhir dari cek browser ("" kalau tidak ada). */
  reject: string;
  add: (files: File[]) => void;
  cancel: (key: string) => void;
  retry: (key: string) => void;
  /** Kosongkan daftar tanpa menghapus di server (dipakai setelah Kirim berhasil). */
  clear: () => void;
  /**
   * Kirim sedang berjalan (true) / gagal (false). Selama ditahan, lampiran tidak
   * dihapus saat halaman ditinggal, karena sedang ditautkan ke tiket/balasan.
   */
  hold: (on: boolean) => void;
  /** Kirim ditolak karena id ini sudah tidak ada di server: tandai gagal supaya bisa diunggah ulang. */
  markMissing: (ids: number[]) => void;
  uploadIds: number[];
  /** Jumlah file yang sedang atau masih menunggu diunggah. */
  pending: number;
  hasFailed: boolean;
  /** Tidak ada yang mengunggah, menunggu, atau gagal. */
  ready: boolean;
};

type Engine = {
  add: (files: File[]) => void;
  cancel: (key: string) => void;
  retry: (key: string) => void;
  clear: () => void;
  hold: (on: boolean) => void;
  markMissing: (ids: number[]) => void;
  dispose: () => void;
};

const MISSING_ERROR = "Lampiran sudah kedaluwarsa di server. Klik Coba lagi untuk mengunggah ulang.";
const LEFT_ERROR = "Upload terhenti karena halaman ditinggalkan. Klik Coba lagi.";

/**
 * Mesin antrean di luar React (state sinkron di closure), memberi tahu React
 * lewat `onItems` / `onReject` setiap kali berubah.
 */
function createEngine(onItems: (items: UploadItem[]) => void, onReject: (msg: string) => void): Engine {
  let items: UploadItem[] = [];
  let active: { key: string; abort: () => void } | null = null;
  let seq = 0;
  let held = false;

  const commit = (next: UploadItem[]) => {
    items = next;
    onItems(next);
  };

  const patch = (key: string, changes: Partial<UploadItem>) => {
    commit(items.map((it) => (it.key === key ? { ...it, ...changes } : it)));
  };

  const stopActive = () => {
    if (!active) return;
    const { abort } = active;
    active = null;
    abort();
  };

  function pump(): void {
    if (active) return;
    const next = items.find((it) => it.status === "queue");
    if (!next) return;

    const key = next.key;
    const now = Date.now();
    patch(key, { status: "up", loaded: 0, startedAt: now, lastProgressAt: now, error: undefined });

    const { promise, abort } = uploadPendingFile(next.file, (loaded) => {
      if (active?.key !== key) return;
      patch(key, { loaded, lastProgressAt: Date.now() });
    });
    active = { key, abort };

    promise.then(
      (upload) => {
        if (active?.key !== key) return;
        active = null;
        patch(key, { status: "done", loaded: next.file.size, uploadId: upload.id });
        pump();
      },
      (err: unknown) => {
        if (active?.key !== key) return; // dibatalkan / dikosongkan
        active = null;

        const kind = err instanceof UploadError ? err.kind : "network";
        if (kind === "aborted") {
          pump();
          return;
        }

        if (kind === "network") {
          // Koneksi putus: file berjalan gagal, yang antre ikut gagal. Yang selesai tetap aman.
          commit(
            items.map((it) => {
              if (it.key === key) {
                const pct = it.file.size > 0 ? Math.floor((it.loaded / it.file.size) * 100) : 0;
                return { ...it, status: "fail", error: `Koneksi terputus di ${pct}%.` };
              }
              if (it.status === "queue") {
                return { ...it, status: "fail", error: "Belum terunggah karena koneksi terputus." };
              }
              return it;
            })
          );
          return;
        }

        const message = err instanceof Error && err.message ? err.message : "Upload gagal.";
        patch(key, { status: "fail", error: message });
        pump();
      }
    );
  }

  return {
    add(files) {
      let lastReject = "";
      const next = [...items];
      for (const file of files) {
        const msg = validateAttachment(file, next.length);
        if (msg) {
          lastReject = msg;
          continue;
        }
        seq += 1;
        next.push({ key: `u${seq}`, file, status: "queue", loaded: 0, startedAt: null, lastProgressAt: null });
      }
      onReject(lastReject);
      commit(next);
      pump();
    },

    cancel(key) {
      const item = items.find((it) => it.key === key);
      if (!item) return;
      if (active?.key === key) stopActive();
      if (item.status === "done" && item.uploadId) {
        void deletePendingUpload(item.uploadId);
      }
      onReject("");
      commit(items.filter((it) => it.key !== key));
      pump();
    },

    retry(key) {
      const item = items.find((it) => it.key === key);
      if (!item || item.status !== "fail") return;
      patch(key, { status: "queue", loaded: 0, error: undefined });
      pump();
    },

    clear() {
      stopActive();
      held = false;
      onReject("");
      commit([]);
    },

    hold(on) {
      held = on;
    },

    markMissing(ids) {
      if (ids.length === 0) return;
      const missing = new Set(ids);
      commit(
        items.map((it) =>
          it.status === "done" && typeof it.uploadId === "number" && missing.has(it.uploadId)
            ? { ...it, status: "fail", loaded: 0, uploadId: undefined, error: MISSING_ERROR }
            : it
        )
      );
    },

    // Halaman ditinggal (pagehide / unmount): hentikan upload yang berjalan dan hapus
    // di server lampiran yang sudah selesai tapi tidak dikirim (fetch keepalive).
    // Kecuali Kirim sedang berjalan (hold) atau sudah berhasil (clear mengosongkan daftar).
    // Daftar ditandai gagal supaya kalau halaman kembali dari bfcache, Coba lagi mengunggah ulang.
    dispose() {
      stopActive();
      if (held) return;
      const ids = items
        .filter((it) => it.status === "done" && typeof it.uploadId === "number")
        .map((it) => it.uploadId as number);
      if (ids.length > 0) discardPendingUploads(ids);
      if (items.some((it) => it.status !== "fail")) {
        commit(
          items.map((it) =>
            it.status === "fail"
              ? it
              : {
                  ...it,
                  status: "fail",
                  loaded: 0,
                  uploadId: undefined,
                  error: it.status === "done" ? MISSING_ERROR : LEFT_ERROR,
                }
          )
        );
      }
    },
  };
}

export function useUploadQueue(): UploadQueue {
  const [items, setItems] = useState<UploadItem[]>([]);
  const [reject, setReject] = useState("");
  const [engine] = useState(() => createEngine(setItems, setReject));

  useEffect(() => {
    const onPageHide = () => engine.dispose();
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      engine.dispose();
    };
  }, [engine]);

  return useMemo(() => {
    const uploadIds = items
      .filter((it) => it.status === "done" && typeof it.uploadId === "number")
      .map((it) => it.uploadId as number);
    const pending = items.filter((it) => it.status === "up" || it.status === "queue").length;
    const hasFailed = items.some((it) => it.status === "fail");
    return {
      items,
      reject,
      add: engine.add,
      cancel: engine.cancel,
      retry: engine.retry,
      clear: engine.clear,
      hold: engine.hold,
      markMissing: engine.markMissing,
      uploadIds,
      pending,
      hasFailed,
      ready: pending === 0 && !hasFailed,
    };
  }, [items, reject, engine]);
}
