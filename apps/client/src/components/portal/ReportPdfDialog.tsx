"use client";

import { useState } from "react";
import { FileDown } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  PDF_GENERIC_ERROR,
  RANGE_OPTIONS,
  REPORT_PDF_LIMIT,
  downloadPdf,
  presetRange,
  reportFallbackName,
  reportPdfUrl,
  type RangeKey,
} from "@/lib/ticket-pdf";
import { cn } from "@/lib/utils";

type Org = { id: number; name: string };

const STATUS_OPTIONS = [
  { value: "", label: "Semua" },
  { value: "open", label: "Open" },
  { value: "closed", label: "Closed" },
];

const FIELD =
  "h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30";

/**
 * Isi dialog report PDF (fitur 6): organisasi, rentang tanggal (WIB), status.
 * Dipisah dari Dialog supaya bisa dites tanpa portal Radix.
 */
export function ReportPdfForm({
  organizations,
  defaultOrganizationId,
  now,
  onDone,
}: {
  organizations: Org[];
  defaultOrganizationId?: number | "";
  /** Untuk test; default saat ini. */
  now?: Date;
  onDone?: () => void;
}) {
  const initial = presetRange("d30", now);
  const [orgId, setOrgId] = useState<number | "">(defaultOrganizationId ?? "");
  const [range, setRange] = useState<RangeKey | null>("d30");
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const dateError = from !== "" && to !== "" && from > to;
  const canDownload = orgId !== "" && !dateError && !busy;

  function pickRange(key: RangeKey) {
    const r = presetRange(key, now);
    setRange(key);
    setFrom(r.from);
    setTo(r.to);
  }

  async function handleDownload() {
    if (orgId === "" || dateError) return;
    setBusy(true);
    setError("");
    try {
      await downloadPdf(
        reportPdfUrl({ organizationId: orgId, from, to, status }),
        reportFallbackName(orgId, from, to)
      );
      onDone?.();
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : PDF_GENERIC_ERROR);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="report-pdf-org" className="mb-1.5 block text-sm font-semibold text-slate-700">
          Organisasi
        </label>
        <select
          id="report-pdf-org"
          className={FIELD}
          value={orgId === "" ? "" : String(orgId)}
          onChange={(e) => setOrgId(e.target.value ? Number(e.target.value) : "")}
          disabled={busy}
        >
          <option value="">Pilih organisasi</option>
          {organizations.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </div>

      <div>
        <span className="mb-1.5 block text-sm font-semibold text-slate-700">Rentang</span>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Rentang tanggal">
          {RANGE_OPTIONS.map((r) => (
            <button
              key={r.key}
              type="button"
              onClick={() => pickRange(r.key)}
              disabled={busy}
              className={cn(
                "rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors",
                range === r.key
                  ? "border-teal-600 bg-teal-600 text-white"
                  : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
              )}
            >
              {r.label}
            </button>
          ))}
        </div>
        <div className="mt-2 flex items-center gap-2">
          <input
            type="date"
            aria-label="Dari tanggal"
            className={FIELD}
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setRange(null);
            }}
            disabled={busy}
          />
          <span className="text-xs text-slate-400">s/d</span>
          <input
            type="date"
            aria-label="Sampai tanggal"
            className={FIELD}
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setRange(null);
            }}
            disabled={busy}
          />
        </div>
        <p className="mt-1 text-xs text-slate-400">Tanggal dibuat tiket, waktu WIB. Kosong berarti tanpa batas.</p>
      </div>

      <div>
        <label htmlFor="report-pdf-status" className="mb-1.5 block text-sm font-semibold text-slate-700">
          Status
        </label>
        <select
          id="report-pdf-status"
          className={FIELD}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          disabled={busy}
        >
          {STATUS_OPTIONS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
        Maksimal {REPORT_PDF_LIMIT} tiket per file. Isi pesan tidak ikut di report.
      </p>

      {dateError && (
        <p className="text-xs text-amber-700">Tanggal &quot;Dari&quot; tidak boleh setelah &quot;Sampai&quot;.</p>
      )}
      {error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </p>
      )}

      <div className="flex justify-end">
        <button
          type="button"
          onClick={handleDownload}
          disabled={!canDownload}
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-teal-700 disabled:opacity-60"
        >
          <FileDown className={cn("size-4", busy && "animate-pulse")} />
          {busy ? "Menyiapkan…" : "Unduh PDF"}
        </button>
      </div>
    </div>
  );
}

/** Dialog "Report tiket (PDF)" untuk daftar tiket portal (superadmin & staf). */
export function ReportPdfDialog({
  open,
  onOpenChange,
  organizations,
  defaultOrganizationId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizations: Org[];
  defaultOrganizationId?: number | "";
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Report tiket (PDF)</DialogTitle>
          <DialogDescription>Daftar tiket satu organisasi, tanpa isi pesan.</DialogDescription>
        </DialogHeader>
        {open && (
          <ReportPdfForm
            organizations={organizations}
            defaultOrganizationId={defaultOrganizationId}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
