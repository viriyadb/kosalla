"use client";

import { useState } from "react";
import { FileDown } from "lucide-react";
import {
  PDF_GENERIC_ERROR,
  downloadPdf,
  ticketFallbackName,
  ticketPdfUrl,
} from "@/lib/ticket-pdf";
import { cn } from "@/lib/utils";

/**
 * Unduh PDF satu tiket (fitur 6). Hanya dirender untuk superadmin & staf Viriya.
 * Catatan internal hanya ikut kalau kotak dicentang; PDF-nya bertanda INTERNAL
 * dan nama filenya berakhiran -internal (diatur server).
 */
export function TicketPdfButton({
  ticketId,
  ticketNumber,
  disabled = false,
}: {
  ticketId: number | string;
  ticketNumber: string;
  disabled?: boolean;
}) {
  const [internal, setInternal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleDownload() {
    setBusy(true);
    setError("");
    try {
      await downloadPdf(ticketPdfUrl(ticketId, internal), ticketFallbackName(ticketNumber, internal));
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : PDF_GENERIC_ERROR);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-600">
          <input
            type="checkbox"
            checked={internal}
            onChange={(e) => setInternal(e.target.checked)}
            disabled={busy}
            className="size-3.5 accent-amber-600"
          />
          Sertakan catatan internal
        </label>
        <button
          type="button"
          onClick={handleDownload}
          disabled={busy || disabled}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border border-[var(--k-line)] bg-white px-4 py-2 text-sm font-semibold text-[var(--k-ink)] transition-colors hover:bg-[var(--k-paper)] disabled:opacity-60"
        >
          <FileDown className={cn("size-4", busy && "animate-pulse")} />
          {busy ? "Menyiapkan…" : "Unduh PDF"}
        </button>
      </div>
      {internal && (
        <p className="text-xs font-medium text-amber-700">
          PDF diberi tanda INTERNAL. Jangan kirim ke customer.
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
