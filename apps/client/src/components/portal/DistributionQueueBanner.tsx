import React from "react";
import Link from "@/components/NavLink";
import { waitingLabel, type AwaitingDistribution } from "@/lib/my-tickets";
import { priorityLabel } from "@/lib/priority";

/** Baris kuning di Tiket Saya PM: tiket proyek yang menunggu didistribusikan (revisi B6). */
export default function DistributionQueueBanner({ data, now }: { data?: AwaitingDistribution | null; now?: Date }) {
  if (!data || data.count === 0) return null;
  const o = data.oldest;

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="font-semibold text-amber-900">{data.count} tiket proyek menunggu Anda distribusikan</p>
        {o && (
          <p className="text-sm text-amber-800">
            {o.ticket_number ?? `#${o.id}`} · {o.subject} · prioritas {priorityLabel(o.priority)} · menunggu {waitingLabel(o.waiting_since, now)}
          </p>
        )}
      </div>
      <Link
        href="/portal/distribution"
        className="shrink-0 rounded-lg bg-teal-600 px-4 py-2 text-center text-sm font-semibold text-white hover:bg-teal-700"
      >
        Buka Distribusi Tiket
      </Link>
    </div>
  );
}
