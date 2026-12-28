"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CircleCheck, CircleSlash, Loader2, Ticket, UsersRound } from "lucide-react";
import { StatCard } from "@/components/admin/ui";
import AvailabilityBoard from "@/components/portal/AvailabilityBoard";
import PageTitle from "@/components/portal/PageTitle";
import { availabilityStats, getAvailability, type AvailabilityTeam } from "@/lib/availability";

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

  const s = teams ? availabilityStats(teams) : null;

  return (
    <div className="space-y-6">
      <PageTitle title="Ketersediaan PIC" subtitle="Beban tiket tiap anggota divisi dan siapa yang sedang tidak tersedia." />
      {/* Kartu angka hanya untuk yang memimpin divisi (revisi T2); akun lain mendapat daftar kosong. */}
      {s && teams && teams.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <StatCard icon={<UsersRound className="size-5" />} tone="teal" value={s.members} label="Anggota divisi" />
          <StatCard icon={<CircleCheck className="size-5" />} tone="emerald" value={s.available} label="Tersedia" />
          <StatCard icon={<CircleSlash className="size-5" />} tone="amber" value={s.away} label="Tidak tersedia" />
          <StatCard icon={<Ticket className="size-5" />} tone="sky" value={s.active} label="Tiket aktif" />
        </div>
      )}
      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {teams === null && !error ? <Loader2 className="h-5 w-5 animate-spin text-slate-400" /> : teams && <AvailabilityBoard teams={teams} onChanged={load} />}
    </div>
  );
}
