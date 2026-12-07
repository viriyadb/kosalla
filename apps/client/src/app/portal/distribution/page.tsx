"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import DistributionBoard from "@/components/portal/DistributionBoard";
import { getDistribution, type Distribution } from "@/lib/projects";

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

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Distribusi Tiket</h1>
        <p className="text-sm text-slate-500">Tiket dari proyek yang PM-nya Anda. Pilih divisi, lalu sistem memilih PIC di divisi itu.</p>
      </div>
      {error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      {data === null && !error ? <Loader2 className="h-5 w-5 animate-spin text-slate-400" /> : data && <DistributionBoard data={data} onChanged={load} />}
    </div>
  );
}
