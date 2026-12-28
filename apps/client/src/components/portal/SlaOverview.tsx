"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AlarmClock, Building2, CircleCheck, Loader2, Settings2, UserRound } from "lucide-react";
import { SectionCard, StatCard, adminInput } from "@/components/admin/ui";
import PageTitle from "@/components/portal/PageTitle";
import { SlaAssessmentTable, SlaOverdueList, pctCls } from "@/components/portal/SlaBoard";
import SlaSettingsForm from "@/components/portal/SlaSettingsForm";
import {
  getSlaAssessment,
  getSlaOverdue,
  getSlaSettings,
  slaTotals,
  type SlaOrgRow,
  type SlaOverdueRow,
  type SlaSettings,
  type SlaSideSummary,
} from "@/lib/sla";
import { cn } from "@/lib/utils";

const RANGES = [30, 90] as const;

function pctValue(s: SlaSideSummary) {
  return s.pct === null ? <span className="text-slate-400">–</span> : <span className={pctCls(s.pct)}>{s.pct}%</span>;
}

function pctLabel(prefix: string, s: SlaSideSummary): string {
  return s.turns === 0 ? `${prefix} · belum ada giliran` : `${prefix} · ${s.on_time}/${s.turns} giliran`;
}

/**
 * Penilaian SLA dua arah (fitur 18 fase 2): superadmin (di /admin/sla, karena
 * superadmin selalu dialihkan dari portal) dan CEO (di /portal/sla).
 */
export default function SlaOverview() {
  const [settings, setSettings] = useState<SlaSettings | null>(null);
  const [rows, setRows] = useState<SlaOrgRow[] | null>(null);
  const [overdue, setOverdue] = useState<SlaOverdueRow[] | null>(null);
  const [days, setDays] = useState<number>(30);
  const [orgId, setOrgId] = useState<number | "">("");
  const [error, setError] = useState("");

  const [denied, setDenied] = useState(false);

  const fail = (e: unknown) => {
    if ((e as { status?: number } | null)?.status === 403) setDenied(true);
    else setError(e instanceof Error ? e.message : "Gagal memuat SLA.");
  };

  // Dimuat ulang saat target berubah (target baru menilai ulang giliran lama).
  useEffect(() => {
    getSlaSettings().then(setSettings).catch(fail);
  }, []);
  useEffect(() => {
    getSlaOverdue().then(setOverdue).catch(fail);
  }, [settings]);
  useEffect(() => {
    getSlaAssessment(days).then(setRows).catch(fail);
  }, [days, settings]);

  const shownRows = useMemo(() => (rows ?? []).filter((r) => orgId === "" || r.organization_id === orgId), [rows, orgId]);
  const shownOverdue = useMemo(() => (overdue ?? []).filter((r) => orgId === "" || r.organization_id === orgId), [overdue, orgId]);
  const viriya = slaTotals(shownRows, "viriya");
  const customer = slaTotals(shownRows, "customer");
  const scope = orgId === "" ? "Semua organisasi" : (rows ?? []).find((r) => r.organization_id === orgId)?.organization ?? "";

  if (denied) {
    return (
      <div role="alert" className="rounded-[14px] border border-[var(--k-line)] bg-white p-6">
        <h1 className="text-lg font-semibold text-[var(--k-ink)]">Anda tidak punya akses ke halaman ini.</h1>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageTitle
        title="Penilaian SLA"
        subtitle="Waktu tiket dibagi dua: menunggu balasan Viriya dan menunggu balasan customer. Masing-masing punya target sendiri dan dinilai terpisah."
      />

      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      <SectionCard icon={<Building2 className="size-4" />} title="Filter">
        <div className="flex flex-wrap items-center gap-3">
          <select aria-label="Organisasi" className={cn(adminInput, "sm:max-w-xs")} value={orgId} onChange={(e) => setOrgId(e.target.value === "" ? "" : Number(e.target.value))}>
            <option value="">Semua organisasi</option>
            {(rows ?? []).map((r) => (
              <option key={r.organization_id} value={r.organization_id}>
                {r.organization}
              </option>
            ))}
          </select>
          <div className="flex gap-1">
            {RANGES.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={cn(
                  "rounded-lg px-3 py-2 text-sm font-semibold transition-colors",
                  d === days ? "bg-teal-600 text-white" : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                )}
              >
                {d} hari terakhir
              </button>
            ))}
          </div>
        </div>
      </SectionCard>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={<CircleCheck className="size-5" />} tone="teal" value={pctValue(viriya)} label={pctLabel("SLA Viriya", viriya)} />
        <StatCard icon={<UserRound className="size-5" />} tone="sky" value={pctValue(customer)} label={pctLabel("SLA customer", customer)} />
        <StatCard icon={<AlarmClock className="size-5" />} tone="rose" value={overdue === null ? "…" : shownOverdue.length} label="Lewat target saat ini" />
        <StatCard icon={<Building2 className="size-5" />} tone="slate" value={rows === null ? "…" : shownRows.length} label={orgId === "" ? "Organisasi" : scope} />
      </div>

      <SectionCard
        icon={<AlarmClock className="size-4" />}
        iconTone="rose"
        title="Sedang menunggu dan sudah lewat target"
        subtitle={overdue === null ? undefined : `${shownOverdue.length} tiket · ${scope}`}
      >
        {overdue === null ? <Loader2 className="mx-auto size-4 animate-spin text-slate-400" /> : <SlaOverdueList rows={shownOverdue} />}
      </SectionCard>

      <SectionCard
        icon={<Building2 className="size-4" />}
        title="Penilaian per organisasi"
        subtitle={`${days} hari terakhir · satu giliran = satu kali menunggu balasan; tepat waktu kalau balasan datang sebelum target`}
      >
        {rows === null ? <Loader2 className="mx-auto size-4 animate-spin text-slate-400" /> : <SlaAssessmentTable rows={shownRows} />}
      </SectionCard>

      <SectionCard icon={<Settings2 className="size-4" />} title="Pengaturan SLA" subtitle="Berlaku untuk semua organisasi">
        {settings ? <SlaSettingsForm value={settings} onSaved={setSettings} /> : <Loader2 className="mx-auto size-4 animate-spin text-slate-400" />}
      </SectionCard>
    </div>
  );
}
