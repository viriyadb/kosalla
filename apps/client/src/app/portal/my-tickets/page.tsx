"use client";

import React, { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import MyTicketsTable from "@/components/portal/MyTicketsTable";
import { getMyTickets, type MyTicketLists } from "@/lib/my-tickets";
import { cn } from "@/lib/utils";

type Tab = "held" | "mentioned";

/**
 * Tiket Saya (fitur 13 fase 2): tiket aktif yang dipegang staf yang login,
 * dan tab "Disebut di tiket" (fitur 14) untuk tiket tempat ia disebut rekan.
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

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Tiket Saya</h1>
        <p className="text-sm text-slate-500">Urut: prioritas tertinggi dulu, lalu yang paling lama menunggu.</p>
      </div>
      <div role="tablist" className="flex gap-2 text-sm">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              "rounded-lg px-3 py-1.5 font-semibold",
              tab === t.key ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
            )}
          >
            {t.label}
            {lists ? ` (${lists[t.key].length})` : ""}
          </button>
        ))}
      </div>
      {error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      {lists === null && !error ? <Loader2 className="h-5 w-5 animate-spin text-slate-400" /> : lists && <MyTicketsTable mode={tab} rows={lists[tab]} />}
    </div>
  );
}
