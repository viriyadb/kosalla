"use client";

import React, { useCallback, useEffect, useState } from "react";
import { FolderKanban, Inbox, Loader2, Send } from "lucide-react";
import { StatCard } from "@/components/admin/ui";
import DistributionBoard from "@/components/portal/DistributionBoard";
import { distributionStats, getDistribution, type Distribution } from "@/lib/projects";

/** Distribusi Tiket (fitur 12 fase 2): antrean tiket proyek untuk PM. */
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

  // Judul halaman sudah di topbar (seperti Ticket History); di sini langsung kartu angka.
  const s = data ? distributionStats(data) : null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        <StatCard icon={<Inbox className="size-5" />} tone="amber" value={s ? s.waiting : "…"} label="Menunggu distribusi" />
        <StatCard icon={<Send className="size-5" />} tone="teal" value={s ? s.doneToday : "…"} label="Didistribusikan hari ini" />
        <StatCard icon={<FolderKanban className="size-5" />} tone="sky" value={s ? s.projects : "…"} label="Proyek Anda" />
      </div>
      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {data === null && !error ? <Loader2 className="h-5 w-5 animate-spin text-slate-400" /> : data && <DistributionBoard data={data} onChanged={load} />}
    </div>
  );
}
