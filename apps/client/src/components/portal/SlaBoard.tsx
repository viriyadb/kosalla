import React from "react";
import Link from "@/components/NavLink";
import { Building2, Clock } from "lucide-react";
import { RowIcon } from "@/components/admin/ui";
import { durationLabel, sideLabel, type SlaOrgRow, type SlaOverdueRow, type SlaSideSummary } from "@/lib/sla";
import { cn } from "@/lib/utils";

export function pctCls(pct: number | null): string {
  if (pct === null) return "text-slate-400";
  if (pct >= 90) return "text-emerald-700";
  if (pct >= 70) return "text-amber-700";
  return "text-rose-700";
}

function SideCell({ s }: { s: SlaSideSummary }) {
  if (s.turns === 0) return <span className="text-xs text-slate-400">Belum ada giliran</span>;
  return (
    <div>
      <span className={cn("text-lg font-extrabold tabular-nums", pctCls(s.pct))}>{s.pct}%</span>
      <span className="block text-xs text-slate-500">
        {s.on_time}/{s.turns} giliran · rata-rata {durationLabel(s.avg_minutes)}
      </span>
      {(s.manual ?? 0) > 0 && <span className="block text-xs text-slate-500">{`${s.manual} dari jam pengerjaan`}</span>}
    </div>
  );
}

/** Penilaian per organisasi (fitur 18): tepat waktu Viriya dan customer, dinilai terpisah. Dipakai di dalam SectionCard. */
export function SlaAssessmentTable({ rows }: { rows: SlaOrgRow[] }) {
  if (rows.length === 0) {
    return <p className="py-6 text-center text-sm text-slate-400">Belum ada giliran yang dinilai di rentang ini.</p>;
  }
  return (
    <div className="-mx-5 -my-5 overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-100 bg-slate-50/60 text-left text-[11px] uppercase tracking-widest text-slate-500">
            <th className="px-5 py-3 font-semibold">Organisasi</th>
            <th className="px-5 py-3 font-semibold">SLA Viriya</th>
            <th className="px-5 py-3 font-semibold">SLA customer</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.organization_id ?? r.organization} className="border-b border-slate-100 last:border-0">
              <td className="px-5 py-3">
                <div className="flex items-center gap-3">
                  <RowIcon icon={<Building2 className="size-4" />} />
                  <span className="font-semibold text-slate-900">{r.organization}</span>
                </div>
              </td>
              <td className="px-5 py-3"><SideCell s={r.viriya} /></td>
              <td className="px-5 py-3"><SideCell s={r.customer} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Tiket open yang sedang menunggu dan sudah lewat target. Dipakai di dalam SectionCard. */
export function SlaOverdueList({ rows }: { rows: SlaOverdueRow[] }) {
  if (rows.length === 0) {
    return <p className="py-6 text-center text-sm text-slate-400">Tidak ada tiket yang lewat target saat ini.</p>;
  }
  return (
    <div className="space-y-2">
      {rows.map((r) => (
        <div key={r.ticket_id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 text-sm">
          <div className="flex min-w-0 items-center gap-3">
            <RowIcon icon={<Clock className="size-4" />} tone={r.side === "viriya" ? "rose" : "amber"} />
            <div className="min-w-0">
              <Link href={`/portal/tickets/${r.ticket_id}`} className="font-semibold text-slate-900 hover:text-teal-700 hover:underline">
                {r.subject}
              </Link>
              <span className="block truncate text-xs text-slate-500">{r.ticket_number ?? `#${r.ticket_id}`} · {r.organization ?? "–"}</span>
            </div>
          </div>
          <div className="text-right">
            <span className={cn("inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide", r.side === "viriya" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-700")}>
              {sideLabel(r.side)}
            </span>
            <span className="mt-0.5 block text-xs text-slate-500">
              {durationLabel(r.minutes)} dari target {durationLabel(r.target_minutes)}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
