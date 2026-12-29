"use client";

import { SURFACE } from "@/lib/surface";
import React, { useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { distributeTicket, type Distribution } from "@/lib/projects";
import { waitingLabel } from "@/lib/my-tickets";
import { PRIORITY_CLS, priorityLabel } from "@/lib/priority";

const selectCls =
  "h-10 min-w-0 flex-1 rounded-[10px] border border-[var(--k-line)] bg-white px-3 text-sm text-[var(--k-ink)] focus:border-[var(--k-petrol)] focus:outline-none sm:max-w-[360px]";

/**
 * Distribusi Tiket (fitur 12): PM memilih divisi untuk tiket proyeknya,
 * lalu sistem memilih PIC otomatis di divisi itu. Tampilan kartu (redesign §6.9).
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
    <div className="space-y-8">
      {message && (
        <p className="rounded-[10px] border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{message}</p>
      )}

      <section>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 className="text-[22px] font-bold tracking-[-0.02em]">Menunggu distribusi</h2>
          <span className="text-sm text-[var(--k-muted)]">Pilih divisi, lalu sistem memilih PIC di divisi itu.</span>
        </div>
        {data.waiting.length === 0 ? (
          <p className={cn(SURFACE, "mt-4 px-5 py-8 text-[var(--k-muted)]")}>Semua tiket sudah didistribusikan.</p>
        ) : (
          <div className="mt-4 flex flex-col gap-4">
            {data.waiting.map((t) => {
              const label = t.ticket_number ?? `#${t.id}`;
              // Masalah di luar proyek: produk ditangani divisi yang tidak ada di proyek.
              const outside = t.product_team && !t.team_groups.some((g) => g.id === t.product_team!.id) ? t.product_team : null;
              return (
                <article key={t.id} className={cn(SURFACE, "p-5")}>
                  <div className="flex flex-wrap items-center gap-2 text-[13px]">
                    <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold", PRIORITY_CLS[t.priority] ?? PRIORITY_CLS.low)}>
                      {priorityLabel(t.priority)}
                    </span>
                    <span className="tabular-nums text-[var(--k-muted)]">menunggu {waitingLabel(t.created_at, now)}</span>
                    <span className="font-mono text-xs text-[var(--k-muted)]">{label}</span>
                  </div>
                  <Link href={`/portal/tickets/${t.id}`} className="mt-2 block break-words text-base font-bold text-[var(--k-ink)] hover:text-[var(--k-petrol)] hover:underline">
                    {t.subject}
                  </Link>
                  <p className="mt-0.5 text-[13.5px] text-[var(--k-muted)]">
                    {[t.organization, t.project].filter(Boolean).join(" · ")}
                  </p>
                  {outside && (
                    <p className="mt-3 rounded-[10px] bg-[#fdf1dc] px-3 py-2 text-[13.5px] text-[#8a5a10]">
                      {`Produk ${t.product_name ?? "tiket ini"} ditangani ${outside.name}, yang bukan divisi proyek ini.`}
                    </p>
                  )}
                  <div className="mt-4 flex flex-wrap items-center gap-2">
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
                      {outside && <option value={outside.id}>{`Sesuai produk: ${t.product_name ?? "produk"} → ${outside.name}`}</option>}
                    </select>
                    <button
                      type="button"
                      className="h-10 rounded-[10px] bg-[var(--k-petrol)] px-4 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
                      disabled={busy === t.id}
                      onClick={() => distribute(t.id, label)}
                    >
                      Distribusikan
                    </button>
                  </div>
                  {rowError[t.id] && <p className="mt-2 text-sm text-[var(--k-signal)]">{rowError[t.id]}</p>}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className={cn(SURFACE, "px-5 pt-4 pb-1")}>
        <h2 className="border-b border-[var(--k-line)] pb-4 text-[22px] font-bold tracking-[-0.02em]">
          {`Sudah didistribusikan hari ini · ${data.done_today.length}`}
        </h2>
        {data.done_today.length === 0 ? (
          <p className="py-4 text-[var(--k-muted)]">Belum ada.</p>
        ) : (
          <ul>
            {data.done_today.map((d) => (
              <li key={d.ticket_id} className="flex flex-col gap-1 border-b border-[var(--k-line)] py-3 last:border-b-0 sm:flex-row sm:items-center sm:justify-between">
                <span className="min-w-0">
                  <span className="mr-2 font-mono text-xs text-[var(--k-muted)]">{d.ticket_number ?? `#${d.ticket_id}`}</span>
                  <Link href={`/portal/tickets/${d.ticket_id}`} className="font-semibold text-[var(--k-ink)] hover:text-[var(--k-petrol)] hover:underline">
                    {d.subject ?? "–"}
                  </Link>
                </span>
                <span className="text-sm text-[var(--k-muted)]">
                  {d.team ?? "–"} · {d.pic ? `PIC ${d.pic}` : "Menunggu anggota tersedia"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-xs text-[var(--k-muted)]">Tiket proyek Anda masuk ke sini dulu. Setelah Anda memilih divisi, sistem memilih PIC yang paling sedikit memegang tiket.</p>
    </div>
  );
}
