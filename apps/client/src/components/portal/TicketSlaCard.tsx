"use client";

import React, { useEffect, useState } from "react";
import { durationLabel, getTicketSla, sideLabel, type SlaTurn, type TicketSla } from "@/lib/sla";
import { cn } from "@/lib/utils";
import type { TicketWork } from "@/lib/work-hours";

const STATUS: Record<SlaTurn["status"], [string, string]> = {
  on_time: ["Tepat waktu", "text-emerald-700"],
  late: ["Lewat target", "text-rose-700"],
  pending: ["Berjalan", "text-slate-500"],
  not_scored: ["Tidak dinilai", "text-[var(--k-muted)]"],
};

function fmt(iso: string | null): string {
  if (!iso) return "sekarang";
  return new Date(iso).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** "Sab, 26 Des" dari "2026-12-26" (tanggal tanpa jam, jadi dibaca sebagai UTC). */
function fmtDay(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("id-ID", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
}

/** Baris kedua: jam pengerjaan tidak punya rentang waktu, hanya tanggal dikerjakan dan pengisinya. */
function detail(t: SlaTurn, work?: TicketWork | null): string {
  if (!t.manual) return `${fmt(t.start)} – ${fmt(t.end)} · ${durationLabel(t.minutes)}`;
  return [work?.date && fmtDay(work.date), durationLabel(t.minutes), work?.by_name && `diisi ${work.by_name}`].filter(Boolean).join(" · ");
}

/** Giliran SLA dua arah satu tiket (fitur 18), hanya untuk staf. */
export default function TicketSlaCard({
  ticketId,
  refreshKey,
  work,
}: {
  ticketId: number | string;
  refreshKey: number;
  work?: TicketWork | null;
}) {
  const [data, setData] = useState<TicketSla | null>(null);

  useEffect(() => {
    getTicketSla(ticketId).then(setData).catch(() => setData(null));
  }, [ticketId, refreshKey]);

  if (!data) return null;

  return (
    <div className="space-y-2 text-sm">
      <p className="text-xs text-slate-500">
        SLA Viriya {data.targets.viriya} · SLA customer {data.targets.customer}
      </p>
      <ul className="space-y-1.5">
        {data.turns.map((t, i) => {
          const [label, cls] = STATUS[t.status];
          return (
            <li key={`${t.start}-${i}`} className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
              <span>
                <span className={cn("font-medium", t.replaced ? "text-slate-500" : "text-slate-800")}>
                  {t.manual ? "Jam pengerjaan" : sideLabel(t.side)}
                </span>
                <span className="block text-xs text-slate-500">{detail(t, work)}</span>
              </span>
              <span className={cn("text-xs font-semibold", cls)}>
                {t.replaced ? "Tidak dinilai, digantikan jam pengerjaan" : label}
                {t.running && t.status === "late" ? " (berjalan)" : ""}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
