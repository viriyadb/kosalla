"use client";

import { SURFACE } from "@/lib/surface";
import React, { useEffect, useState } from "react";
import { History } from "lucide-react";
import { getTicketHistory, type TicketHistoryItem } from "@/lib/ticket-assignment";
import { cn } from "@/lib/utils";

/** Warna titik timeline per jenis kejadian. */
const DOT: Record<string, string> = {
  created: "bg-slate-400",
  distributed: "bg-indigo-400",
  pic_auto: "bg-teal-500",
  pic_changed: "bg-amber-500",
  pic_waiting: "bg-amber-300",
  transferred: "bg-indigo-500",
  closed: "bg-red-500",
  reopened: "bg-green-500",
};

function fmtWhen(iso: string | null) {
  if (!iso) return "-";
  try {
    return new Date(iso).toLocaleString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

/**
 * Riwayat tiket (fitur 11 fase 2). Server sudah menyaring isi untuk customer,
 * jadi komponen ini sama untuk staf dan customer.
 */
export default function TicketHistory({
  ticketId,
  refreshKey = 0,
}: {
  ticketId: number | string;
  refreshKey?: number;
}) {
  const [items, setItems] = useState<TicketHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    (async () => {
      try {
        const rows = await getTicketHistory(ticketId);
        if (alive) setItems(rows);
      } catch (e: unknown) {
        if (alive) setError(e instanceof Error ? e.message : "Terjadi kesalahan");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [ticketId, refreshKey]);

  return (
    <div className={`${SURFACE} overflow-hidden`}>
      <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
          <History className="size-4" />
        </div>
        <h2 className="text-base font-bold text-[var(--k-ink)]">Riwayat</h2>
        {!loading && !error && items.length > 0 && (
          <span className="text-xs text-[var(--k-muted)]">{items.length} kejadian</span>
        )}
      </div>
      <div className="p-5">
        {loading ? (
          <p className="text-sm text-[var(--k-muted)]">Memuat riwayat…</p>
        ) : error ? (
          <p className="text-sm text-red-600">Gagal memuat riwayat: {error}</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-[var(--k-muted)]">
            Belum ada riwayat. Tiket yang dibuat sebelum fitur ini tidak punya riwayat.
          </p>
        ) : (
          <ol className="space-y-4">
            {items.map((it) => (
              <li key={it.id} className="flex gap-3">
                <span className="relative flex w-3 shrink-0 justify-center pt-1.5">
                  <i className={cn("block size-2.5 rounded-full", DOT[it.type] ?? "bg-slate-300")} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold break-words text-[var(--k-ink)]">{it.title}</p>
                  {it.detail && <p className="mt-0.5 text-[13px] break-words text-[var(--k-muted)]">{it.detail}</p>}
                  <p className="mt-0.5 text-xs text-[var(--k-muted)]">{fmtWhen(it.at)}</p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
