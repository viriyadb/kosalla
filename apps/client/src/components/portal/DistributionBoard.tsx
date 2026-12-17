"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Inbox, Send } from "lucide-react";
import { cn } from "@/lib/utils";
import { distributeTicket, type Distribution } from "@/lib/projects";
import { waitingLabel } from "@/lib/my-tickets";
import { PRIORITY_CLS, priorityLabel } from "@/lib/priority";
import { RT } from "@/lib/responsive-table";

const selectCls =
  "rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30";

/**
 * Distribusi Tiket (fitur 12): PM memilih divisi untuk tiket proyeknya,
 * lalu sistem memilih PIC otomatis di divisi itu.
 */
export default function DistributionBoard({ data, onChanged, now }: { data: Distribution; onChanged: () => void; now?: Date }) {
  const [choice, setChoice] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // Error tampil di baris tiket yang gagal, bukan di atas tabel (revisi T13).
  const [rowError, setRowError] = useState<Record<number, string>>({});
  const setErrorFor = (id: number, text: string | null) =>
    setRowError((r) => {
      const next = { ...r };
      if (text) next[id] = text;
      else delete next[id];
      return next;
    });

  async function distribute(id: number, label: string) {
    const teamId = Number(choice[id] ?? "");
    if (!teamId) {
      setErrorFor(id, "Pilih divisi dulu.");
      return;
    }
    setBusy(id);
    setMessage(null);
    setErrorFor(id, null);
    try {
      const res = await distributeTicket(id, teamId);
      const team = res.data.team?.name ?? "divisi";
      setMessage(res.data.pic ? `${label} ke ${team}. PIC otomatis: ${res.data.pic.name}.` : `${label} ke ${team}. Belum ada anggota yang tersedia, sistem mencoba lagi.`);
      onChanged();
    } catch (e) {
      setErrorFor(id, e instanceof Error ? e.message : "Gagal mendistribusikan.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      {message && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{message}</p>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <header className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
            <Inbox className="size-4" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-xs font-bold uppercase tracking-widest text-slate-600">Menunggu distribusi</h2>
            <p className="mt-0.5 text-xs text-slate-400">Pilih divisi, lalu sistem memilih PIC di divisi itu.</p>
          </div>
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-700">{data.waiting.length}</span>
        </header>
        <div className="overflow-x-auto">
          <table className={RT.table}>
            <thead className={RT.head}>
              <tr className="bg-slate-50/70 text-left text-[11px] uppercase tracking-widest text-slate-500">
                <th className="px-5 py-3 font-semibold">Tiket</th>
                <th className="px-5 py-3 font-semibold">Proyek</th>
                <th className="px-5 py-3 font-semibold">Prioritas</th>
                <th className="px-5 py-3 font-semibold">Menunggu</th>
                <th className="px-5 py-3 font-semibold">Divisi</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody className={RT.body}>
              {data.waiting.length === 0 ? (
                <tr className={RT.emptyRow}>
                  <td colSpan={6} className={cn(RT.emptyCell, "px-4 py-6 text-center text-slate-500")}>
                    Semua tiket sudah didistribusikan.
                  </td>
                </tr>
              ) : (
                data.waiting.map((t) => {
                  const label = t.ticket_number ?? `#${t.id}`;
                  return (
                    <tr key={t.id} className={RT.row}>
                      <td className={RT.main}>
                        <span className="block font-mono text-xs text-teal-700">{label}</span>
                        <Link href={`/portal/tickets/${t.id}`} className="font-semibold text-slate-900 hover:text-teal-700 hover:underline">
                          {t.subject}
                        </Link>
                        {t.organization && <span className="block text-xs text-slate-500">{t.organization}</span>}
                      </td>
                      <td className={cn(RT.cell, "text-slate-700")}>{t.project}</td>
                      <td className={RT.cell}><span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-semibold", PRIORITY_CLS[t.priority] ?? PRIORITY_CLS.low)}>{priorityLabel(t.priority)}</span></td>
                      <td className={cn(RT.cell, "tabular-nums")}>{waitingLabel(t.created_at, now)}</td>
                      <td className={cn(RT.cell, "min-w-0 flex-1 md:flex-none")}>
                        <select
                          aria-label={`Divisi untuk ${label}`}
                          className={selectCls}
                          value={choice[t.id] ?? ""}
                          onChange={(e) => setChoice((c) => ({ ...c, [t.id]: e.target.value }))}
                        >
                          <option value="">Pilih divisi…</option>
                          {t.team_groups.map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.name}
                            </option>
                          ))}
                          {/* Masalah di luar proyek: teruskan ke divisi produk tiket. */}
                          {t.product_team && !t.team_groups.some((g) => g.id === t.product_team!.id) && (
                            <option value={t.product_team.id}>
                              {`Sesuai produk: ${t.product_name ?? "produk"} → ${t.product_team.name}`}
                            </option>
                          )}
                        </select>
                        {rowError[t.id] && <p className="mt-1 text-xs text-rose-700">{rowError[t.id]}</p>}
                      </td>
                      <td className={RT.cell}>
                        <button
                          type="button"
                          className="rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
                          disabled={busy === t.id}
                          onClick={() => distribute(t.id, label)}
                        >
                          Distribusikan
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <header className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-600">
            <Send className="size-4" />
          </div>
          <h2 className="text-xs font-bold uppercase tracking-widest text-slate-600">Sudah didistribusikan hari ini</h2>
        </header>
        <table className={RT.table}>
          <thead className={RT.head}>
            <tr className="bg-slate-50/70 text-left text-[11px] uppercase tracking-widest text-slate-500">
              <th className="px-5 py-3 font-semibold">Tiket</th>
              <th className="px-5 py-3 font-semibold">Subjek</th>
              <th className="px-5 py-3 font-semibold">Divisi</th>
              <th className="px-5 py-3 font-semibold">PIC otomatis</th>
            </tr>
          </thead>
          <tbody className={RT.body}>
            {data.done_today.length === 0 ? (
              <tr className={RT.emptyRow}>
                <td colSpan={4} className={cn(RT.emptyCell, "px-4 py-4 text-slate-500")}>
                  Belum ada.
                </td>
              </tr>
            ) : (
              data.done_today.map((d) => (
                <tr key={d.ticket_id} className={RT.row}>
                  <td className={cn(RT.main, "font-mono text-xs text-teal-700")}>{d.ticket_number ?? `#${d.ticket_id}`}</td>
                  <td className={cn(RT.main, "font-semibold text-slate-900")}>
                    <Link href={`/portal/tickets/${d.ticket_id}`} className="hover:text-teal-700 hover:underline">
                      {d.subject ?? "–"}
                    </Link>
                  </td>
                  <td className={RT.cell}>{d.team ?? "–"}</td>
                  <td className={RT.cell}>{d.pic ?? "Menunggu anggota tersedia"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      <p className="text-xs text-slate-500">Tiket proyek Anda masuk ke sini dulu. Setelah Anda memilih divisi, sistem memilih PIC yang paling sedikit memegang tiket.</p>
    </div>
  );
}
