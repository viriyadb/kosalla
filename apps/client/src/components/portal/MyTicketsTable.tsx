"use client";

import Link from "@/components/NavLink";
import { lastSenderLabel, waitingLabel, type MyTicket } from "@/lib/my-tickets";
import { cn } from "@/lib/utils";
import { RT } from "@/lib/responsive-table";
import { PRIORITY_CLS, priorityLabel } from "@/lib/priority";
import { SLA_TONE_CLS, slaLabel } from "@/lib/sla-label";

const SENDER_CLS: Record<string, string> = {
  customer: "bg-amber-50 text-amber-700 border-amber-200",
  viriya: "bg-teal-50 text-teal-700 border-teal-200",
};

/**
 * Tabel Tiket Saya (fitur 13). Urutan dari server: prioritas, lalu paling lama menunggu.
 * mode "mentioned" (fitur 14): kolom terakhir = siapa yang menyebut.
 * Kolom Giliran (redesign §6.7): giliran SLA berjalan; tiket internal "Tanpa SLA".
 */
export default function MyTicketsTable({ rows, now, mode = "held" }: { rows: MyTicket[]; now?: Date; mode?: "held" | "mentioned" }) {
  const mentioned = mode === "mentioned";
  if (rows.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-slate-400">
        {mentioned ? "Belum ada tiket yang menyebut Anda." : "Tidak ada tiket aktif yang Anda pegang."}
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className={RT.table}>
        <thead className={RT.head}>
          <tr className="bg-slate-50/70 text-left text-[11px] uppercase tracking-widest text-slate-500">
            <th className="px-5 py-3 font-semibold">Tiket</th>
            <th className="px-5 py-3 font-semibold">Organisasi</th>
            <th className="px-5 py-3 font-semibold">Prioritas</th>
            <th className="px-5 py-3 font-semibold">Giliran</th>
            <th className="px-5 py-3 font-semibold">Menunggu</th>
            <th className="px-5 py-3 font-semibold">{mentioned ? "Disebut oleh" : "Terakhir"}</th>
            <th className="sticky right-0 bg-slate-50 px-5 py-3 font-semibold">
              <span className="sr-only">Aksi</span>
            </th>
          </tr>
        </thead>
        <tbody className={RT.body}>
          {rows.map((t) => (
            <tr key={t.id} className={RT.row}>
              <td className={RT.main}>
                <span className="flex items-center gap-1.5">
                  <span className="whitespace-nowrap font-mono text-xs text-teal-700">{t.ticket_number ?? `#${t.id}`}</span>
                  {t.is_internal && (
                    <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold text-violet-700">Internal</span>
                  )}
                </span>
                <Link href={`/portal/tickets/${t.id}`} className="font-semibold text-slate-900 hover:text-teal-700 hover:underline">
                  {t.subject}
                </Link>
              </td>
              <td className={cn(RT.cell, "text-slate-700")}>{t.organization ?? "–"}</td>
              <td className={RT.cell}>
                <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold", PRIORITY_CLS[t.priority] ?? PRIORITY_CLS.low)}>
                  {priorityLabel(t.priority)}
                </span>
              </td>
              <td className={RT.cell}>
                <SlaCell sla={t.is_internal ? null : t.sla} />
              </td>
              <td className={cn(RT.cell, "tabular-nums text-slate-700")}>{waitingLabel(t.waiting_since, now)}</td>
              <td className={RT.cell}>
                {mentioned ? (
                  <span className="inline-flex rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">
                    {t.mentioned_by ?? "–"}
                  </span>
                ) : (
                  <span className={cn("inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold", SENDER_CLS[t.last_public_from ?? ""] ?? "border-slate-200 bg-slate-50 text-slate-500")}>
                    {lastSenderLabel(t.last_public_from)}
                  </span>
                )}
              </td>
              <td className={cn(RT.cell, "w-full md:sticky md:right-0 md:w-auto md:bg-white md:pl-3")}>
                <Link
                  href={`/portal/tickets/${t.id}`}
                  aria-label={`Detail tiket ${t.ticket_number ?? `#${t.id}`}`}
                  className="flex min-h-11 items-center justify-center whitespace-nowrap rounded-[10px] border border-[var(--k-petrol)] bg-white px-4 font-semibold text-[var(--k-petrol)] hover:bg-[var(--k-petrol-2)]"
                >
                  Detail tiket
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SlaCell({ sla }: { sla: MyTicket["sla"] }) {
  const label = slaLabel(sla);
  return (
    <span data-tone={label.tone} className={cn("whitespace-nowrap text-[13.5px] font-bold tabular-nums", SLA_TONE_CLS[label.tone])}>
      {label.text}
    </span>
  );
}
