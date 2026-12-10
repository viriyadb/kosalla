"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Inbox, Send } from "lucide-react";
import { cn } from "@/lib/utils";
import { distributeTicket, type Distribution } from "@/lib/projects";
import { waitingLabel } from "@/lib/my-tickets";

const PRIORITY_CLS: Record<string, string> = {
  high: "bg-rose-50 text-rose-700",
  normal: "bg-sky-50 text-sky-700",
  low: "bg-slate-100 text-slate-600",
};

const selectCls =
  "rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30";

/**
 * Distribusi Tiket (fitur 12): PM memilih divisi untuk tiket proyeknya,
 * lalu sistem memilih PIC otomatis di divisi itu.
 */
export default function DistributionBoard({ data, onChanged, now }: { data: Distribution; onChanged: () => void; now?: Date }) {
  const [choice, setChoice] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  async function distribute(id: number, label: string) {
    const teamId = Number(choice[id] ?? "");
    if (!teamId) {
      setMessage({ tone: "err", text: "Pilih divisi dulu." });
      return;
    }
    setBusy(id);
    setMessage(null);
    try {
      const res = await distributeTicket(id, teamId);
      const team = res.data.team?.name ?? "divisi";
      setMessage({
        tone: "ok",
        text: res.data.pic ? `${label} ke ${team}. PIC otomatis: ${res.data.pic.name}.` : `${label} ke ${team}. Belum ada anggota yang tersedia, sistem mencoba lagi.`,
      });
      onChanged();
    } catch (e) {
      setMessage({ tone: "err", text: e instanceof Error ? e.message : "Gagal mendistribusikan." });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      {message && (
        <p className={message.tone === "ok" ? "rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700" : "rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"}>
          {message.text}
        </p>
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
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50/70 text-left text-[11px] uppercase tracking-widest text-slate-500">
                <th className="px-5 py-3 font-semibold">Tiket</th>
                <th className="px-5 py-3 font-semibold">Proyek</th>
                <th className="px-5 py-3 font-semibold">Prioritas</th>
                <th className="px-5 py-3 font-semibold">Menunggu</th>
                <th className="px-5 py-3 font-semibold">Divisi</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody>
              {data.waiting.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    Semua tiket sudah didistribusikan.
                  </td>
                </tr>
              ) : (
                data.waiting.map((t) => {
                  const label = t.ticket_number ?? `#${t.id}`;
                  return (
                    <tr key={t.id} className="border-t border-slate-100 hover:bg-slate-50/60">
                      <td className="px-5 py-3">
                        <span className="block font-mono text-xs text-teal-700">{label}</span>
                        <Link href={`/portal/tickets/${t.id}`} className="font-semibold text-slate-900 hover:text-teal-700 hover:underline">
                          {t.subject}
                        </Link>
                        {t.organization && <span className="block text-xs text-slate-500">{t.organization}</span>}
                      </td>
                      <td className="px-5 py-3 text-slate-700">{t.project}</td>
                      <td className="px-5 py-3"><span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-semibold", PRIORITY_CLS[t.priority] ?? PRIORITY_CLS.low)}>{t.priority}</span></td>
                      <td className="px-5 py-3 tabular-nums">{waitingLabel(t.created_at, now)}</td>
                      <td className="px-5 py-3">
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
                        </select>
                      </td>
                      <td className="px-5 py-3">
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
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-50/70 text-left text-[11px] uppercase tracking-widest text-slate-500">
              <th className="px-5 py-3 font-semibold">Tiket</th>
              <th className="px-5 py-3 font-semibold">Divisi</th>
              <th className="px-5 py-3 font-semibold">PIC otomatis</th>
            </tr>
          </thead>
          <tbody>
            {data.done_today.length === 0 ? (
              <tr>
                <td colSpan={3} className="px-4 py-4 text-slate-500">
                  Belum ada.
                </td>
              </tr>
            ) : (
              data.done_today.map((d) => (
                <tr key={d.ticket_id} className="border-t border-slate-100 hover:bg-slate-50/60">
                  <td className="px-5 py-3 font-mono text-xs text-teal-700">{d.ticket_number ?? `#${d.ticket_id}`}</td>
                  <td className="px-5 py-3">{d.team ?? "–"}</td>
                  <td className="px-5 py-3">{d.pic ?? "Menunggu anggota tersedia"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      <p className="text-xs text-slate-500">Proyek tanpa PM tetap jalan seperti sekarang: divisi diambil dari produk.</p>
    </div>
  );
}
