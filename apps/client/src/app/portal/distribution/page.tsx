"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import DistributionBoard from "@/components/portal/DistributionBoard";
import { distributionStats, getDistribution, type Distribution } from "@/lib/projects";

function Stat({ value, label, petrol }: { value: number | string; label: string; petrol?: boolean }) {
  return (
    <div>
      <span className={`block text-[38px] font-extrabold leading-none tracking-[-0.04em] tabular-nums ${petrol ? "text-[var(--k-petrol)]" : ""}`}>
        {value}
      </span>
      <span className="text-[var(--k-muted)]">{label}</span>
    </div>
  );
}

/** Distribusi Tiket (fitur 12 fase 2; redesign §6.9): antrean tiket proyek untuk PM. */
export default function DistributionPage() {
  const [data, setData] = useState<Distribution | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    getDistribution()
      .then((d) => {
        setData(d);
        setError("");
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Gagal memuat antrean."));
  }, []);

  useEffect(load, [load]);

  const s = data ? distributionStats(data) : null;

  return (
    <div className="grid gap-9 lg:grid-cols-[minmax(0,1fr)_220px]">
      <main className="min-w-0 space-y-6">
        <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-[-0.035em] text-[var(--k-ink)]">Distribusi Tiket</h1>
        {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
        {data === null && !error ? (
          <Loader2 className="h-5 w-5 animate-spin text-[var(--k-muted)]" />
        ) : (
          data && <DistributionBoard data={data} onChanged={load} />
        )}
      </main>
      <aside className="grid grid-cols-3 gap-[18px] pt-1.5 lg:flex lg:flex-col lg:gap-7">
        <Stat value={s ? s.waiting : "…"} label="menunggu distribusi" petrol />
        <Stat value={s ? s.doneToday : "…"} label="didistribusikan hari ini" />
        <Stat value={s ? s.projects : "…"} label="proyek Anda" />
      </aside>
    </div>
  );
}
