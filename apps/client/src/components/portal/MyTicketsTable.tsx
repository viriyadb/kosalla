"use client";

import Link from "next/link";
import { lastSenderLabel, waitingLabel, type MyTicket } from "@/lib/my-tickets";
import { cn } from "@/lib/utils";

const PRIORITY_CLS: Record<string, string> = {
  high: "bg-rose-50 text-rose-700 border-rose-200",
  normal: "bg-sky-50 text-sky-700 border-sky-200",
  low: "bg-slate-50 text-slate-600 border-slate-200",
};

const SENDER_CLS: Record<string, string> = {
  customer: "bg-amber-50 text-amber-700 border-amber-200",
  viriya: "bg-teal-50 text-teal-700 border-teal-200",
};

/**
 * Tabel Tiket Saya (fitur 13). Urutan dari server: prioritas, lalu paling lama menunggu.
 * mode "mentioned" (fitur 14): kolom terakhir = siapa yang menyebut.
 */
export default function MyTicketsTable({ rows, now, mode = "held" }: { rows: MyTicket[]; now?: Date; mode?: "held" | "mentioned" }) {
  const mentioned = mode === "mentioned";
  if (rows.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
        {mentioned ? "Belum ada tiket yang menyebut Anda." : "Tidak ada tiket aktif yang Anda pegang."}
      </p>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
            <th className="px-4 py-3 font-semibold">Tiket</th>
            <th className="px-4 py-3 font-semibold">Organisasi</th>
            <th className="px-4 py-3 font-semibold">Prioritas</th>
            <th className="px-4 py-3 font-semibold">Menunggu</th>
            <th className="px-4 py-3 font-semibold">{mentioned ? "Disebut oleh" : "Terakhir"}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t.id} className="border-b border-slate-100 last:border-0">
              <td className="px-4 py-3">
                <span className="block font-mono text-xs text-slate-500">{t.ticket_number ?? `#${t.id}`}</span>
                <Link href={`/portal/tickets/${t.id}`} className="font-medium text-slate-900 hover:text-teal-700 hover:underline">
                  {t.subject}
                </Link>
              </td>
              <td className="px-4 py-3 text-slate-700">{t.organization ?? "–"}</td>
              <td className="px-4 py-3">
                <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold", PRIORITY_CLS[t.priority] ?? PRIORITY_CLS.low)}>
                  {t.priority}
                </span>
              </td>
              <td className="px-4 py-3 tabular-nums text-slate-700">{waitingLabel(t.waiting_since, now)}</td>
              <td className="px-4 py-3">
                {mentioned ? (
                  <span className="inline-flex rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">
                    {t.mentioned_by ?? "–"}
                  </span>
                ) : (
                  <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold", SENDER_CLS[t.last_public_from ?? ""] ?? "border-slate-200 bg-slate-50 text-slate-500")}>
                    {lastSenderLabel(t.last_public_from)}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
