// src/lib/ticket-pdf.ts
// Export tiket ke PDF (fitur 6): URL endpoint, rentang tanggal cepat (WIB),
// dan unduh PDF yang menampilkan pesan server bila ditolak.

import { API_BASE, getToken } from "@/lib/api";

export const PDF_GENERIC_ERROR = "Gagal membuat PDF. Coba lagi.";

/** Batas tiket per PDF report (sama dengan server). */
export const REPORT_PDF_LIMIT = 500;

export function ticketPdfUrl(ticketId: number | string, internal: boolean): string {
  return `${API_BASE}/tickets/${encodeURIComponent(String(ticketId))}/pdf${internal ? "?internal=1" : ""}`;
}

export type ReportPdfFilter = {
  organizationId: number;
  from?: string;
  to?: string;
  status?: string;
};

export function reportPdfUrl(f: ReportPdfFilter): string {
  const qs = new URLSearchParams();
  qs.set("organization_id", String(f.organizationId));
  if (f.from) qs.set("from", f.from);
  if (f.to) qs.set("to", f.to);
  if (f.status) qs.set("status", f.status);
  return `${API_BASE}/tickets/report-pdf?${qs.toString()}`;
}

/* ------------------------------------------------------------------ */
/*  Rentang tanggal cepat — dihitung dari tanggal hari ini di WIB      */
/* ------------------------------------------------------------------ */

export type RangeKey = "d30" | "prev" | "ytd" | "all";

export const RANGE_OPTIONS: Array<{ key: RangeKey; label: string }> = [
  { key: "d30", label: "30 hari" },
  { key: "prev", label: "Bulan lalu" },
  { key: "ytd", label: "Tahun ini" },
  { key: "all", label: "Semua" },
];

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000; // WIB tidak punya DST

const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** Tanggal hari ini di WIB, format YYYY-MM-DD. */
export function todayWib(now: Date = new Date()): string {
  return ymd(new Date(now.getTime() + WIB_OFFSET_MS));
}

export function presetRange(key: RangeKey, now: Date = new Date()): { from: string; to: string } {
  const today = todayWib(now);
  const [y, m, d] = today.split("-").map(Number);

  switch (key) {
    case "d30":
      return { from: ymd(new Date(Date.UTC(y, m - 1, d - 29))), to: today };
    case "prev":
      return {
        from: ymd(new Date(Date.UTC(y, m - 2, 1))),
        to: ymd(new Date(Date.UTC(y, m - 1, 0))),
      };
    case "ytd":
      return { from: `${y}-01-01`, to: today };
    default:
      return { from: "", to: "" };
  }
}

/* ------------------------------------------------------------------ */
/*  Nama file                                                          */
/* ------------------------------------------------------------------ */

export function filenameFromDisposition(header: string | null | undefined): string | null {
  if (!header) return null;

  const star = header.match(/filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/);
  if (star) {
    try {
      return decodeURIComponent(star[1].trim().replace(/^"|"$/g, ""));
    } catch {
      /* lanjut ke filename= biasa */
    }
  }

  const plain = header.match(/filename\s*=\s*("([^"]*)"|[^;]+)/);
  if (plain) {
    const name = (plain[2] ?? plain[1]).trim();
    return name || null;
  }
  return null;
}

export function ticketFallbackName(ticketNumber: string, internal: boolean): string {
  const safe = String(ticketNumber || "tiket").replace(/[^A-Za-z0-9._-]+/g, "-");
  return `${safe}${internal ? "-internal" : ""}.pdf`;
}

export function reportFallbackName(organizationId: number, from?: string, to?: string): string {
  const compact = (s: string) => s.replace(/-/g, "");
  const range = !from && !to ? "semua" : `${from ? compact(from) : "awal"}-${to ? compact(to) : "kini"}`;
  return `report-tiket-org-${organizationId}-${range}.pdf`;
}

/* ------------------------------------------------------------------ */
/*  Unduh                                                              */
/* ------------------------------------------------------------------ */

/**
 * Unduh PDF dari API (Bearer token → blob → anchor).
 * Ditolak (4xx) → Error berisi pesan server (mis. lewat batas 500 tiket).
 * Error lain → "Gagal membuat PDF. Coba lagi."
 */
export async function downloadPdf(url: string, fallbackName: string): Promise<void> {
  const token = getToken();
  const headers: Record<string, string> = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(url, { headers, credentials: "include", cache: "no-store" });
  } catch {
    throw new Error(PDF_GENERIC_ERROR);
  }

  if (!res.ok) {
    let msg = "";
    if (res.status < 500) {
      try {
        const data = (await res.json()) as { message?: unknown } | null;
        if (typeof data?.message === "string") msg = data.message;
      } catch {
        /* bukan JSON */
      }
    }
    throw new Error(msg || PDF_GENERIC_ERROR);
  }

  const name = filenameFromDisposition(res.headers.get("content-disposition")) ?? fallbackName;
  const blob = await res.blob();
  const blobUrl = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = blobUrl;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(blobUrl);
}
