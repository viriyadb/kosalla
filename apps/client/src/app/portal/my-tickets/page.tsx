"use client";

import React, { useEffect, useState } from "react";
import Link from "@/components/NavLink";
import { Loader2 } from "lucide-react";
import MyTicketsTable from "@/components/portal/MyTicketsTable";
import PageTitle from "@/components/portal/PageTitle";
import DistributionQueueBanner from "@/components/portal/DistributionQueueBanner";
import { getMyTickets, myTicketStats, type MyTicketLists } from "@/lib/my-tickets";
import { SURFACE } from "@/lib/surface";
import { cn } from "@/lib/utils";

type Tab = "held" | "mentioned";

function Stat({ value, label, tone, children }: { value: number | string; label: string; tone?: "late" | "petrol"; children?: React.ReactNode }) {
  return (
    <div className={cn(SURFACE, "min-w-0 px-4 py-4 xl:flex-1")}>
      <span
        className={cn(
          "block text-[32px] font-extrabold leading-none tracking-[-0.04em] tabular-nums",
          tone === "late" && "text-[var(--k-signal)]",
          tone === "petrol" && "text-[var(--k-petrol)]",
        )}
      >
        {value}
      </span>
      <span className="mt-1 block text-sm text-[var(--k-muted)]">{label}</span>
      {children}
    </div>
  );
}

/**
 * Tiket Saya (fitur 13 fase 2; redesign "Lacak tiket" §6.7): tiket aktif yang dipegang staf
 * yang login + tab "Disebut di tiket" (fitur 14). Kolom Giliran = SLA berjalan; angka ringkas di atas.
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
  const pm = lists?.awaitingDistribution ?? null;

  return (
    <div>
      <main className="min-w-0 space-y-6">
        <PageTitle title="Tiket Saya" />

        {/* Revisi B6: PM melihat antrean distribusinya paling atas. */}
        <DistributionQueueBanner data={pm} />

        {/* Angka ringkas di atas, supaya tabel dan tombol "Detail tiket" mendapat lebar penuh. */}
        <aside aria-label="Angka ringkas" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:flex xl:gap-4">
          <Stat value={s ? s.held : "…"} label="dipegang" />
          <Stat value={s ? s.late : "…"} label="lewat SLA" tone={s && s.late > 0 ? "late" : undefined} />
          <Stat value={s ? s.high : "…"} label="prioritas tinggi" />
          <Stat value={s ? s.mentioned : "…"} label="disebut di tiket" />
          {/* Revisi pasca-E2E B14: hanya giliran Viriya yang menunggu lebih dari sehari. */}
          <Stat value={s ? s.waitingOverDay : "…"} label="menunggu balasan Anda > 1 hari" tone={s && s.waitingOverDay > 0 ? "late" : undefined} />
          {pm && (
            <Stat value={pm.count} label="menunggu distribusi" tone="petrol">
              <Link href="/portal/distribution" className="mt-1 block text-sm font-semibold text-[var(--k-petrol)] hover:underline">
                Buka Distribusi Tiket
              </Link>
            </Stat>
          )}
        </aside>

        {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

        <div className={cn(SURFACE, "overflow-hidden")}>
          <div className="flex flex-wrap items-end justify-between gap-x-3 border-b border-[var(--k-line)] px-3 pt-1.5">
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
                      "-mb-px flex items-center gap-1.5 border-b-[3px] px-3 py-2.5 text-[15px] font-bold transition-colors",
                      active ? "border-[var(--k-petrol)] text-[var(--k-ink)]" : "border-transparent text-[var(--k-muted)] hover:text-[var(--k-ink)]",
                    )}
                  >
                    {t.label}{" "}
                    {lists && (
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums",
                          active ? "bg-[var(--k-petrol-2)] text-[var(--k-petrol)]" : "bg-[var(--k-paper)] text-[var(--k-muted)]",
                        )}
                      >
                        {lists[t.key].length}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <span className="px-2 pb-2.5 text-xs text-[var(--k-muted)]">
              {tab === "mentioned"
                ? 'Tiket di "Disebut" hilang sendiri setelah Anda menanggapi'
                : "Prioritas tertinggi dulu, lalu yang paling lama menunggu"}
            </span>
          </div>
          {lists === null && !error ? (
            <div className="flex justify-center p-8">
              <Loader2 className="h-5 w-5 animate-spin text-[var(--k-muted)]" />
            </div>
          ) : (
            lists && <MyTicketsTable mode={tab} rows={lists[tab]} />
          )}
        </div>
      </main>
    </div>
  );
}
