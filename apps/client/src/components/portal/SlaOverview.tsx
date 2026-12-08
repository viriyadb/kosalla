"use client";

import React, { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { SlaAssessmentTable, SlaOverdueList } from "@/components/portal/SlaBoard";
import SlaSettingsForm from "@/components/portal/SlaSettingsForm";
import { getSlaAssessment, getSlaOverdue, getSlaSettings, type SlaOrgRow, type SlaOverdueRow, type SlaSettings } from "@/lib/sla";

const RANGES = [30, 90] as const;

/**
 * Penilaian SLA dua arah (fitur 18 fase 2): superadmin (di /admin/sla, karena
 * superadmin selalu dialihkan dari portal) dan CEO (di /portal/sla).
 */
export default function SlaOverview() {
  const [settings, setSettings] = useState<SlaSettings | null>(null);
  const [rows, setRows] = useState<SlaOrgRow[] | null>(null);
  const [overdue, setOverdue] = useState<SlaOverdueRow[] | null>(null);
  const [days, setDays] = useState<number>(30);
  const [error, setError] = useState("");

  const fail = (e: unknown) => setError(e instanceof Error ? e.message : "Gagal memuat SLA.");

  useEffect(() => {
    getSlaSettings().then(setSettings).catch(fail);
    getSlaOverdue().then(setOverdue).catch(fail);
  }, []);

  // Dimuat ulang saat rentang atau target berubah (target baru menilai ulang giliran lama).
  useEffect(() => {
    getSlaAssessment(days).then(setRows).catch(fail);
  }, [days, settings]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Penilaian SLA</h1>
        <p className="text-sm text-slate-500">
          Waktu tiket dibagi dua: saat menunggu balasan Viriya dan saat menunggu balasan customer. Masing-masing punya target sendiri dan dinilai terpisah.
        </p>
      </div>
      {error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-800">Sedang menunggu dan sudah lewat target</h2>
        {overdue === null ? <Loader2 className="size-4 animate-spin text-slate-400" /> : <SlaOverdueList rows={overdue} />}
      </section>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-800">Penilaian per organisasi</h2>
          <div className="flex gap-1 text-xs">
            {RANGES.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={d === days ? "rounded-md bg-slate-900 px-2.5 py-1 font-semibold text-white" : "rounded-md px-2.5 py-1 font-semibold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"}
              >
                {d} hari
              </button>
            ))}
          </div>
        </div>
        <p className="text-xs text-slate-500">Satu giliran = satu kali menunggu balasan. Tepat waktu kalau balasan datang sebelum target.</p>
        {rows === null ? <Loader2 className="size-4 animate-spin text-slate-400" /> : <SlaAssessmentTable rows={rows} />}
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-800">Pengaturan SLA</h2>
        {settings && <SlaSettingsForm value={settings} onSaved={setSettings} />}
      </section>
    </div>
  );
}
