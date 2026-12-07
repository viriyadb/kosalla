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
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-2">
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
          className="inline-flex items-center gap-1.5 rounded-lg border border-teal-300 bg-teal-50 px-4 py-2 text-sm font-medium text-teal-700 shadow-sm transition-colors hover:bg-teal-100 disabled:opacity-60"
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
