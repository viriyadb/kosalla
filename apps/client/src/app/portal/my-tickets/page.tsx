"use client";

import React, { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import MyTicketsTable from "@/components/portal/MyTicketsTable";
import { getMyTickets, type MyTicket } from "@/lib/my-tickets";

/** Tiket Saya (fitur 13 fase 2): tiket aktif yang dipegang staf yang login. */
export default function MyTicketsPage() {
  const [rows, setRows] = useState<MyTicket[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    getMyTickets()
      .then(setRows)
      .catch((e) => setError(e instanceof Error ? e.message : "Gagal memuat tiket."));
  }, []);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Tiket Saya</h1>
        <p className="text-sm text-slate-500">Urut: prioritas tertinggi dulu, lalu yang paling lama menunggu.</p>
      </div>
      <div className="flex gap-2 text-sm">
        <span className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white">Dipegang{rows ? ` (${rows.length})` : ""}</span>
      </div>
      {error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      {rows === null && !error ? <Loader2 className="h-5 w-5 animate-spin text-slate-400" /> : rows && <MyTicketsTable rows={rows} />}
    </div>
  );
}
