"use client";

import { useState } from "react";
import { sourcesText } from "@/lib/assistant";
import { createTicketDraft, draftTextToHtml, type TicketDraftResult } from "@/lib/ticket-ai";

type Props = {
  ticketId: number;
  /** Isi kotak balasan dengan HTML draf (staf tetap menekan Kirim sendiri). */
  onUse(html: string): void;
  onDiscard?(): void;
};

/**
 * "✦ Buat draf AI" di kotak balasan staf (G4 fitur 24). Draf dibuat hanya saat
 * diklik, tampil berlabel "belum terkirim", dan tidak pernah terkirim sendiri.
 */
export default function TicketAiDraft({ ticketId, onUse, onDiscard }: Props) {
  const [draft, setDraft] = useState<TicketDraftResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setError(null);
    setLoading(true);
    try {
      setDraft(await createTicketDraft(ticketId));
    } catch (e) {
      setError((e as Error).message || "Draf AI gagal dibuat, coba lagi.");
    } finally {
      setLoading(false);
    }
  }

  if (draft) {
    return (
      <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-3 text-sm">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-violet-700">Draf AI · belum terkirim</p>
        <div className="whitespace-pre-wrap text-slate-800">{draft.content}</div>
        {draft.sources.length > 0 && <p className="mt-2 text-xs text-slate-500">Sumber: {sourcesText(draft.sources)}</p>}
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            onClick={() => {
              setDraft(null);
              onDiscard?.();
            }}
          >
            Buang
          </button>
          <button
            type="button"
            className="rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700"
            onClick={() => {
              onUse(draftTextToHtml(draft.content));
              setDraft(null);
            }}
          >
            Pakai draf
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={loading}
        onClick={create}
        className="rounded-lg border border-violet-300 bg-white px-3 py-1.5 text-xs font-semibold text-violet-700 hover:bg-violet-50 disabled:opacity-60"
      >
        {loading ? "Menyusun draf…" : "✦ Buat draf AI"}
      </button>
      {error && <span className="text-xs text-slate-500">{error}</span>}
    </div>
  );
}
