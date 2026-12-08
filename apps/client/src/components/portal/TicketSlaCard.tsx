"use client";

import React, { useEffect, useState } from "react";
import { durationLabel, getTicketSla, sideLabel, type SlaTurn, type TicketSla } from "@/lib/sla";
import { cn } from "@/lib/utils";

const STATUS: Record<SlaTurn["status"], [string, string]> = {
  on_time: ["Tepat waktu", "text-emerald-700"],
  late: ["Lewat target", "text-rose-700"],
  pending: ["Berjalan", "text-slate-500"],
  not_scored: ["Tidak dinilai", "text-slate-400"],
};

function fmt(iso: string | null): string {
  if (!iso) return "sekarang";
  return new Date(iso).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** Giliran SLA dua arah satu tiket (fitur 18), hanya untuk staf. */
export default function TicketSlaCard({ ticketId, refreshKey }: { ticketId: number | string; refreshKey: number }) {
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
                <span className="font-medium text-slate-800">{sideLabel(t.side)}</span>
                <span className="block text-xs text-slate-500">
                  {fmt(t.start)} – {fmt(t.end)} · {durationLabel(t.minutes)}
                </span>
              </span>
              <span className={cn("text-xs font-semibold", cls)}>
                {label}
                {t.running && t.status === "late" ? " (berjalan)" : ""}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
