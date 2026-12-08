import React from "react";
import Link from "next/link";
import { durationLabel, sideLabel, type SlaOrgRow, type SlaOverdueRow, type SlaSideSummary } from "@/lib/sla";
import { cn } from "@/lib/utils";

function pctCls(pct: number | null): string {
  if (pct === null) return "text-slate-400";
  if (pct >= 90) return "text-emerald-700";
  if (pct >= 70) return "text-amber-700";
  return "text-rose-700";
}

function SideCell({ s }: { s: SlaSideSummary }) {
  if (s.turns === 0) return <span className="text-xs text-slate-400">Belum ada giliran</span>;
  return (
    <div>
      <span className={cn("text-base font-bold tabular-nums", pctCls(s.pct))}>{s.pct}%</span>
      <span className="block text-xs text-slate-500">
        {s.on_time}/{s.turns} giliran · rata-rata {durationLabel(s.avg_minutes)}
      </span>
    </div>
  );
}

/** Penilaian per organisasi (fitur 18): tepat waktu Viriya dan customer, dinilai terpisah. */
export function SlaAssessmentTable({ rows }: { rows: SlaOrgRow[] }) {
  if (rows.length === 0) {
    return <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Belum ada giliran yang dinilai di rentang ini.</p>;
  }
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
            <th className="px-4 py-3 font-semibold">Organisasi</th>
            <th className="px-4 py-3 font-semibold">SLA Viriya</th>
            <th className="px-4 py-3 font-semibold">SLA customer</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.organization} className="border-b border-slate-100 last:border-0">
              <td className="px-4 py-3 font-medium text-slate-900">{r.organization}</td>
              <td className="px-4 py-3"><SideCell s={r.viriya} /></td>
              <td className="px-4 py-3"><SideCell s={r.customer} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Tiket open yang sedang menunggu dan sudah lewat target. */
export function SlaOverdueList({ rows }: { rows: SlaOverdueRow[] }) {
  if (rows.length === 0) {
    return <p className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500">Tidak ada tiket yang lewat target saat ini.</p>;
  }
  return (
    <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
      {rows.map((r) => (
        <li key={r.ticket_id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
          <div className="min-w-0">
            <span className="block font-mono text-xs text-slate-500">{r.ticket_number ?? `#${r.ticket_id}`} · {r.organization ?? "–"}</span>
            <Link href={`/portal/tickets/${r.ticket_id}`} className="font-medium text-slate-900 hover:text-teal-700 hover:underline">
              {r.subject}
            </Link>
          </div>
          <div className="text-right">
            <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold", r.side === "viriya" ? "border-rose-200 bg-rose-50 text-rose-700" : "border-amber-200 bg-amber-50 text-amber-700")}>
              {sideLabel(r.side)}
            </span>
            <span className="block text-xs text-slate-500">
              {durationLabel(r.minutes)} dari target {durationLabel(r.target_minutes)}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}
