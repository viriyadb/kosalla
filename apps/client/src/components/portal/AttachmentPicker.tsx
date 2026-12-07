"use client";

// Lampiran dengan persentase upload (fitur 8). File diunggah begitu dipilih,
// satu per satu; antrean dan aturannya ada di useUploadQueue / lib/uploads.

import React, { useRef } from "react";
import { Paperclip } from "lucide-react";
import type { UploadItem, UploadQueue } from "@/hooks/useUploadQueue";
import {
  ACCEPT_ATTR,
  ALLOWED_LABEL,
  MAX_FILES,
  estimateRemainingSeconds,
  formatRemaining,
  formatSize,
} from "@/lib/uploads";

function percent(it: UploadItem): number {
  if (it.file.size <= 0) return 0;
  return Math.min(100, Math.floor((it.loaded / it.file.size) * 100));
}

function elapsedMs(it: UploadItem): number {
  return it.startedAt !== null && it.lastProgressAt !== null ? it.lastProgressAt - it.startedAt : 0;
}

function rowText(it: UploadItem): string {
  const size = formatSize(it.file.size);
  if (it.status === "queue") return `Menunggu giliran · ${size}`;
  if (it.status === "done") return `Terunggah · ${size}`;
  if (it.status === "fail") return it.error || "Upload gagal.";

  if (it.file.size > 0 && it.loaded >= it.file.size) return "Menyelesaikan…";
  const eta = estimateRemainingSeconds(it.loaded, it.file.size, elapsedMs(it));
  const tail = eta === null ? "menghitung sisa waktu…" : `sisa sekitar ${formatRemaining(eta)}`;
  return `Mengunggah ${percent(it)}% · ${formatSize(it.loaded)} dari ${size} · ${tail}`;
}

/** Baris ringkas kalau lebih dari satu file belum selesai. */
function summaryText(items: UploadItem[]): string | null {
  const active = items.filter((it) => it.status === "up" || it.status === "queue");
  if (active.length < 2) return null;

  const total = active.reduce((s, it) => s + it.file.size, 0);
  const sent = active.reduce((s, it) => s + it.loaded, 0);
  let text = `Sisa ${active.length} file · ${formatSize(sent)} dari ${formatSize(total)}`;

  const cur = active.find((it) => it.status === "up");
  if (cur) {
    // Kecepatan file yang sedang berjalan dipakai untuk semua sisa byte.
    const eta = estimateRemainingSeconds(cur.loaded, cur.loaded + (total - sent), elapsedMs(cur));
    if (eta !== null) text += ` · sekitar ${formatRemaining(eta)} lagi`;
  }
  return text;
}

const btn =
  "rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";

export default function AttachmentPicker({
  queue,
  disabled = false,
}: {
  queue: UploadQueue;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const { items } = queue;
  const summary = summaryText(items);

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPT_ATTR}
        onChange={(e) => {
          queue.add(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
        className="hidden"
      />

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 hover:shadow disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Paperclip className="size-4" aria-hidden="true" />
          Lampirkan file…
        </button>
        <span className="text-xs text-slate-500">
          Maks {MAX_FILES} file · 10 MB per file · {ALLOWED_LABEL}
        </span>
      </div>

      {queue.reject ? (
        <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-2 text-sm text-red-700">
          {queue.reject}
        </div>
      ) : null}

      {items.length > 0 && (
        <ul className="divide-y rounded-lg border bg-white">
          {items.map((it) => {
            const pct = percent(it);
            const showBar = it.status === "up" || it.status === "fail";
            const name = it.file.name;
            return (
              <li key={it.key} className="flex items-start justify-between gap-3 px-3 py-2">
                <div className="min-w-0 flex-1 text-sm">
                  <div className="truncate font-medium text-slate-900">{name}</div>
                  <div className={it.status === "fail" ? "text-xs text-red-600" : "text-xs text-slate-500"}>
                    {rowText(it)}
                  </div>
                  {showBar && (
                    <div
                      role="progressbar"
                      aria-label={`Progres ${name}`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={pct}
                      className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100"
                    >
                      <div
                        className={
                          it.status === "fail"
                            ? "h-full bg-red-400"
                            : "h-full bg-teal-500 transition-[width] duration-200"
                        }
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {it.status === "up" || it.status === "queue" ? (
                    <button
                      type="button"
                      className={btn}
                      aria-label={`Batalkan ${name}`}
                      onClick={() => queue.cancel(it.key)}
                    >
                      Batalkan
                    </button>
                  ) : it.status === "fail" ? (
                    <>
                      <button
                        type="button"
                        className={btn}
                        aria-label={`Coba lagi ${name}`}
                        disabled={disabled}
                        onClick={() => queue.retry(it.key)}
                      >
                        Coba lagi
                      </button>
                      <button
                        type="button"
                        className={btn}
                        aria-label={`Hapus ${name}`}
                        disabled={disabled}
                        onClick={() => queue.cancel(it.key)}
                      >
                        Hapus
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className={btn}
                      aria-label={`Hapus ${name}`}
                      disabled={disabled}
                      onClick={() => queue.cancel(it.key)}
                    >
                      Hapus
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <p className="text-xs text-slate-500" aria-live="polite">
        {summary
          ? summary
          : queue.pending === 0 && queue.hasFailed
            ? "Ada lampiran yang gagal. Klik Coba lagi atau Hapus sebelum mengirim."
            : items.length === 0
              ? "Belum ada lampiran. Upload langsung berjalan begitu file dilampirkan."
              : null}
      </p>
    </div>
  );
}
