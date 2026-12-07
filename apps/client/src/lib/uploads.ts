// src/lib/uploads.ts
// Lampiran sementara (fitur 8 Persentase upload): file diunggah begitu dipilih,
// satu per satu, lalu ditautkan saat Kirim lewat upload_ids[].

import { API_BASE, apiFetch, getToken } from "./api";

export const MAX_FILES = 5;
export const MAX_SIZE = 10 * 1024 * 1024; // 10MB

// Harus sama dengan aturan backend (PendingUploadController / TicketAttachmentController: mimes:...)
export const ALLOWED_EXT = ["pdf", "png", "jpg", "jpeg", "doc", "docx", "xls", "xlsx", "txt", "zip"];
export const ALLOWED_LABEL = ALLOWED_EXT.join(", ");
export const ACCEPT_ATTR = ALLOWED_EXT.map((e) => `.${e}`).join(",");

export type PendingUpload = {
  id: number;
  original_name: string;
  size: number;
  mime_type: string | null;
};

export type UploadErrorKind = "network" | "aborted" | "server";

export class UploadError extends Error {
  kind: UploadErrorKind;
  status?: number;

  constructor(kind: UploadErrorKind, message: string, status?: number) {
    super(message);
    this.name = "UploadError";
    this.kind = kind;
    this.status = status;
  }
}

export function fileExt(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
}

/** Aturan browser sebelum diunggah. `currentCount` = jumlah lampiran yang sudah ada di daftar. */
export function validateAttachment(file: File, currentCount: number): string | null {
  const ext = fileExt(file.name);
  if (!ALLOWED_EXT.includes(ext)) {
    return ext
      ? `${file.name} tidak dilampirkan: jenis file .${ext} tidak diizinkan.`
      : `${file.name} tidak dilampirkan: jenis file tidak diizinkan.`;
  }
  if (file.size > MAX_SIZE) {
    return `${file.name} tidak dilampirkan: ${formatSize(file.size)}, maksimal 10 MB per file.`;
  }
  if (currentCount >= MAX_FILES) {
    return `${file.name} tidak dilampirkan: maksimal ${MAX_FILES} file.`;
  }
  return null;
}

/** 640 KB, 8,4 MB (koma desimal). */
export function formatSize(bytes: number): string {
  if (bytes <= 0) return "0 KB";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1).replace(".", ",")} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** 12 detik, 3 menit. */
export function formatRemaining(seconds: number): string {
  const s = Math.max(1, Math.ceil(seconds));
  if (s < 60) return `${s} detik`;
  return `${Math.ceil(s / 60)} menit`;
}

/** Sisa detik dari kecepatan rata-rata file yang sedang berjalan; null kalau data belum cukup. */
export function estimateRemainingSeconds(loaded: number, total: number, elapsedMs: number): number | null {
  if (loaded <= 0 || elapsedMs < 500) return null;
  const perSecond = loaded / (elapsedMs / 1000);
  return Math.max(0, total - loaded) / perSecond;
}

/**
 * Unggah satu file ke POST /uploads dengan XHR supaya progres terbaca.
 * `onProgress(loadedBytes)` dipetakan ke ukuran file (body multipart sedikit lebih besar).
 */
export function uploadPendingFile(
  file: File,
  onProgress: (loaded: number) => void
): { promise: Promise<PendingUpload>; abort: () => void } {
  const xhr = new XMLHttpRequest();

  const promise = new Promise<PendingUpload>((resolve, reject) => {
    xhr.open("POST", `${API_BASE}/uploads`);
    xhr.setRequestHeader("Accept", "application/json");
    const token = getToken();
    if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.withCredentials = true;

    xhr.upload.onprogress = (e: ProgressEvent) => {
      if (!e.lengthComputable || e.total <= 0) return;
      onProgress(Math.min(file.size, Math.round((e.loaded / e.total) * file.size)));
    };

    xhr.onload = () => {
      let json: { upload?: PendingUpload; message?: string } | null = null;
      try {
        json = JSON.parse(xhr.responseText);
      } catch {
        json = null;
      }
      if (xhr.status >= 200 && xhr.status < 300 && json?.upload) {
        resolve(json.upload);
        return;
      }
      reject(new UploadError("server", json?.message || `Upload gagal (status ${xhr.status}).`, xhr.status));
    };
    xhr.onerror = () => reject(new UploadError("network", "Koneksi terputus."));
    xhr.ontimeout = () => reject(new UploadError("network", "Koneksi terputus."));
    xhr.onabort = () => reject(new UploadError("aborted", "Upload dibatalkan."));

    const fd = new FormData();
    fd.append("file", file);
    xhr.send(fd);
  });

  return { promise, abort: () => xhr.abort() };
}

/** Hapus lampiran sementara di server. Best effort: gagal pun dibersihkan jadwal server. */
export async function deletePendingUpload(id: number): Promise<void> {
  try {
    await apiFetch<void>(`/uploads/${id}`, { method: "DELETE" });
  } catch {
    // diabaikan
  }
}

/**
 * Halaman ditinggal (pagehide / unmount): hapus lampiran yang sudah terunggah
 * tapi tidak jadi dikirim. `keepalive` supaya request tetap jalan walau
 * halaman sudah ditutup. Best effort: yang lolos dibuang server (batas per
 * user, lalu jadwal 24 jam).
 */
export function discardPendingUploads(ids: number[]): void {
  if (ids.length === 0) return;
  const headers: Record<string, string> = { Accept: "application/json" };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  for (const id of ids) {
    try {
      void fetch(`${API_BASE}/uploads/${id}`, {
        method: "DELETE",
        headers,
        credentials: "include",
        keepalive: true,
      }).catch(() => {});
    } catch {
      // diabaikan
    }
  }
}

/** `missing_upload_ids` dari body 422 server (lampiran kedaluwarsa / sudah dibersihkan). */
export function missingUploadIds(payload: unknown): number[] {
  if (!payload || typeof payload !== "object") return [];
  const raw = (payload as { missing_upload_ids?: unknown }).missing_upload_ids;
  if (!Array.isArray(raw)) return [];
  return raw.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0);
}
