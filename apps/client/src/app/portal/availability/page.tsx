"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import AvailabilityBoard from "@/components/portal/AvailabilityBoard";
import { getAvailability, type AvailabilityTeam } from "@/lib/availability";

/** Ketersediaan PIC (fitur 10 fase 2): untuk Team Lead dan superadmin. */
export default function AvailabilityPage() {
  const [teams, setTeams] = useState<AvailabilityTeam[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    getAvailability()
      .then((t) => {
        setTeams(t);
        setError("");
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Gagal memuat data."));
  }, []);

  useEffect(load, [load]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Ketersediaan PIC</h1>
        <p className="text-sm text-slate-500">
          Team Lead melihat beban kerja tiap anggota, menandai siapa yang tidak tersedia, dan mengalihkan tiket aktifnya.
        </p>
      </div>
      {error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      {teams === null && !error ? <Loader2 className="h-5 w-5 animate-spin text-slate-400" /> : teams && <AvailabilityBoard teams={teams} onChanged={load} />}
    </div>
  );
}
