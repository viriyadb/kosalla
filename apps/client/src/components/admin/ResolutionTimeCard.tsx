import React from "react";
import { Info } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Kotak "Waktu penyelesaian" di Dashboard Admin (revisi B11). Ini bukan penilaian
 * SLA dua arah (halaman Penilaian SLA), jadi kata SLA tidak dipakai di sini.
 */
export default function ResolutionTimeCard({
  avgLabel,
  targetHours,
  pct,
  late,
}: {
  avgLabel: string;
  targetHours: number;
  pct: number | null;
  late: number;
}) {
  return (
    <>
      <h3 className="text-sm font-bold text-slate-900">Waktu penyelesaian rata-rata (target {targetHours} jam)</h3>
      <div className="mt-2 flex items-end gap-3">
        <span className="text-3xl font-extrabold leading-none text-slate-900">{avgLabel}</span>
      </div>
      <p className="mt-1 text-xs text-slate-500">Dari tiket dibuat sampai ditutup</p>

      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
        <div
          className={cn("h-full rounded-full transition-all", (pct ?? 0) >= 80 ? "bg-emerald-500" : (pct ?? 0) >= 50 ? "bg-amber-500" : "bg-rose-500")}
          style={{ width: `${pct ?? 0}%` }}
        />
      </div>
      <div className="mt-3 flex items-center gap-6">
        <div>
          <span className="text-lg font-bold text-emerald-600">{pct != null ? `${pct}%` : "—"}</span>{" "}
          <span className="ml-1 text-xs text-slate-500">selesai dalam target</span>
        </div>
        <div>
          <span className="text-lg font-bold text-rose-600">{late}</span>{" "}
          <span className="ml-1 text-xs text-slate-500">melebihi target</span>
        </div>
      </div>

      <p className="mt-3 flex items-start gap-1.5 rounded-lg bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-500">
        <Info className="mt-0.5 size-3.5 shrink-0 text-slate-400" />
        <span>
          <b className="font-semibold text-slate-600">Melebihi target</b> = waktu dari tiket dibuat sampai ditutup lebih dari {targetHours} jam. Tiket yang{" "}
          <b className="font-semibold text-slate-600">belum ditutup</b> dihitung dari lama berjalan sejak dibuat, jadi tiket lama yang belum selesai otomatis
          melebihi target.
        </span>
      </p>
    </>
  );
}
