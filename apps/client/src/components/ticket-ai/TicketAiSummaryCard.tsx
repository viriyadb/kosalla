"use client";

import { useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { createTicketSummary, getTicketAi, type SummaryRow } from "@/lib/ticket-ai";

const fmt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }) : "";

type Props = {
  ticketId: number;
  initial: SummaryRow | null;
  /** Berubah setelah ada pesan baru, supaya tanda "Ada pesan baru" ter-update. */
  refreshKey?: number;
};

/**
 * Kartu "Ringkasan AI" di detail tiket (G4 fitur 26), khusus staf. Dibuat hanya
 * saat diklik; ringkasan terakhir disimpan dan ditandai bila ada pesan baru.
 */
export default function TicketAiSummaryCard({ ticketId, initial, refreshKey = 0 }: Props) {
  const [summary, setSummary] = useState<SummaryRow | null>(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const firstKey = useRef(refreshKey);

  useEffect(() => setSummary(initial), [initial]);

  useEffect(() => {
    if (refreshKey === firstKey.current) return;
    let alive = true;
    getTicketAi(ticketId)
      .then((r) => alive && setSummary(r.latest_summary))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [refreshKey, ticketId]);

  async function summarize() {
    setError(null);
    setLoading(true);
    try {
      setSummary(await createTicketSummary(ticketId));
    } catch (e) {
      setError((e as Error).message || "Ringkasan gagal dibuat, coba lagi.");
    } finally {
      setLoading(false);
    }
  }

  const button = (label: string) => (
    <button
      type="button"
      disabled={loading}
      onClick={summarize}
      className="rounded-lg border border-violet-300 bg-white px-3 py-1.5 text-xs font-semibold text-violet-700 hover:bg-violet-50 disabled:opacity-60"
    >
      {loading ? "Meringkas…" : label}
    </button>
  );

  return (
    <div className="overflow-hidden rounded-2xl border border-violet-200 bg-white shadow-sm">
      <div className="flex items-center gap-3 border-b border-violet-100 bg-violet-50 px-5 py-4">
        <div className="flex size-8 items-center justify-center rounded-lg bg-violet-100 text-violet-700">
          <Sparkles className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-xs font-bold uppercase tracking-widest text-slate-600">Ringkasan AI</h3>
          <p className="mt-0.5 text-xs text-slate-500">Hanya terlihat staf</p>
        </div>
        {!summary && button("✦ Ringkas")}
      </div>
      <div className="space-y-3 p-5 text-sm">
        {!summary && !error && <p className="text-slate-500">Belum ada ringkasan. Klik Ringkas untuk membuatnya.</p>}
        {summary && (
          <>
            <dl className="space-y-2">
              {(
                [
                  ["Masalah", summary.masalah],
                  ["Sudah dicoba", summary.sudah_dicoba],
                  ["Posisi sekarang", summary.posisi],
                ] as const
              ).map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs font-semibold text-slate-500">{label}</dt>
                  <dd className="text-slate-800">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="text-xs text-slate-500">
              Dibuat {fmt(summary.created_at)}
              {summary.created_by ? ` oleh ${summary.created_by}` : ""}
            </p>
            {summary.stale && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                <span>{summary.stale_reason === "ticket_closed" ? "Tiket ditutup setelah ringkasan ini dibuat" : "Ada pesan baru sejak ringkasan"}</span>
                {button("✦ Ringkas lagi")}
              </div>
            )}
          </>
        )}
        {error && <p className="text-xs text-slate-500">{error}</p>}
      </div>
    </div>
  );
}
