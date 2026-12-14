"use client";

import React, { useEffect, useState } from "react";
import { AtSign, Clock, Flag, Inbox, Loader2, Ticket } from "lucide-react";
import { StatCard } from "@/components/admin/ui";
import MyTicketsTable from "@/components/portal/MyTicketsTable";
import DistributionQueueBanner from "@/components/portal/DistributionQueueBanner";
import { getMyTickets, myTicketStats, type MyTicketLists } from "@/lib/my-tickets";
import { cn } from "@/lib/utils";

type Tab = "held" | "mentioned";

/**
 * Tiket Saya (fitur 13 fase 2): tiket aktif yang dipegang staf yang login,
 * dan tab "Disebut di tiket" (fitur 14) untuk tiket tempat ia disebut rekan.
 * Tampilan mengikuti Ticket History: kartu angka, tab bergaris bawah, tabel di dalam kartu.
 */
export default function MyTicketsPage() {
  const [lists, setLists] = useState<MyTicketLists | null>(null);
  const [tab, setTab] = useState<Tab>("held");
  const [error, setError] = useState("");

  useEffect(() => {
    getMyTickets()
      .then(setLists)
      .catch((e) => setError(e instanceof Error ? e.message : "Gagal memuat tiket."));
  }, []);

  const tabs: { key: Tab; label: string }[] = [
    { key: "held", label: "Dipegang" },
    { key: "mentioned", label: "Disebut di tiket" },
  ];
  const s = lists ? myTicketStats(lists) : null;

  return (
    <div className="space-y-6">
      {/* Revisi B6: PM melihat antrean distribusinya sebagai kartu pertama. */}
      <div className={cn("grid grid-cols-2 gap-3 sm:gap-4", lists?.awaitingDistribution ? "lg:grid-cols-5" : "lg:grid-cols-4")}>
        {lists?.awaitingDistribution && (
          <StatCard icon={<Inbox className="size-5" />} tone="amber" value={lists.awaitingDistribution.count} label="Menunggu distribusi" />
        )}
        <StatCard icon={<Ticket className="size-5" />} tone="teal" value={s ? s.held : "…"} label="Dipegang" />
        <StatCard icon={<Flag className="size-5" />} tone="rose" value={s ? s.high : "…"} label="Prioritas tinggi" />
        <StatCard icon={<Clock className="size-5" />} tone="amber" value={s ? s.waitingOverDay : "…"} label="Menunggu balasan Anda > 1 hari" />
        <StatCard icon={<AtSign className="size-5" />} tone="sky" value={s ? s.mentioned : "…"} label="Disebut di tiket" />
      </div>

      <DistributionQueueBanner data={lists?.awaitingDistribution} />

      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 px-5 pt-3">
          <div role="tablist" className="flex gap-1">
            {tabs.map((t) => {
              const active = tab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(t.key)}
                  className={cn(
                    "-mb-px flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors",
                    active ? "border-teal-600 text-teal-700" : "border-transparent text-slate-500 hover:text-slate-700"
                  )}
                >
                  {t.label}
                  {lists && (
                    <span className={cn("rounded-full px-1.5 py-0.5 text-xs font-semibold", active ? "bg-teal-100 text-teal-700" : "bg-slate-100 text-slate-600")}>
                      {lists[t.key].length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <span className="pb-3 text-xs text-slate-400">
            {tab === "mentioned"
              ? 'Tiket di "Disebut" hilang sendiri setelah Anda menanggapi'
              : "Prioritas tertinggi dulu, lalu yang paling lama menunggu"}
          </span>
        </div>
        {lists === null && !error ? (
          <div className="flex justify-center p-8">
            <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
          </div>
        ) : (
          lists && <MyTicketsTable mode={tab} rows={lists[tab]} />
        )}
      </div>
    </div>
  );
}
