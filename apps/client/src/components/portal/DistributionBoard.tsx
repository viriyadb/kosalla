"use client";

import { SURFACE } from "@/lib/surface";
import React, { useState } from "react";
import Link from "@/components/NavLink";
import { cn } from "@/lib/utils";
import FilterSelect from "@/components/portal/tickets/FilterSelect";
import ResetFilterButton from "@/components/portal/tickets/ResetFilterButton";
import TicketPreviewPanel, { type PreviewTarget } from "@/components/portal/TicketPreviewPanel";
import { distributeTicket, type Distribution } from "@/lib/projects";
import { waitingLabel } from "@/lib/my-tickets";
import { PRIORITY_CLS, priorityLabel } from "@/lib/priority";

const selectCls =
  "h-10 min-w-0 flex-1 rounded-[10px] border border-[var(--k-line)] bg-white px-3 text-sm text-[var(--k-ink)] focus:border-[var(--k-petrol)] focus:outline-none sm:max-w-[360px]";

const DETAIL_BTN =
  "h-10 shrink-0 rounded-[10px] border border-[var(--k-petrol)] bg-white px-4 text-sm font-semibold text-[var(--k-petrol)] hover:bg-[var(--k-petrol-2)]";

const DONE_RANGES = [
  { value: 1, label: "Hari ini" },
  { value: 7, label: "7 hari terakhir" },
  { value: 30, label: "30 hari terakhir" },
  { value: 90, label: "3 bulan terakhir" },
];

const NO_FILTER = { q: "", project: "", priority: "" };

type Filterable = { ticket_number: string | null; subject?: string | null; organization?: string | null; project?: string | null; priority?: string | null };

function matches(t: Filterable, f: typeof NO_FILTER): boolean {
  const q = f.q.trim().toLowerCase();
  return (
    (!f.project || t.project === f.project) &&
    (!f.priority || t.priority === f.priority) &&
    (!q || [t.ticket_number, t.subject, t.organization].some((v) => v?.toLowerCase().includes(q)))
  );
}

/** "29 Des, 10.50" (WIB) */
const doneAt = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });

/**
 * Distribusi Tiket (fitur 12): PM memilih divisi untuk tiket proyeknya,
 * lalu sistem memilih PIC otomatis di divisi itu. Tampilan kartu (redesign §6.9).
 */
export default function DistributionBoard({
  data,
  onChanged,
  now,
  doneDays = 1,
  onDoneDaysChange,
}: {
  data: Distribution;
  onChanged: () => void;
  now?: Date;
  doneDays?: number;
  onDoneDaysChange?: (days: number) => void;
}) {
  const [filter, setFilter] = useState(NO_FILTER);
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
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

  const allDone = data.done ?? data.done_today;
  const waiting = data.waiting.filter((t) => matches(t, filter));
  const done = allDone.filter((d) => matches(d, filter));
  const filtered = Object.values(filter).some((v) => v.trim());
  const projects = [...new Set([...data.waiting, ...allDone].map((t) => t.project).filter((p): p is string => !!p))].sort();
  const pick = (key: keyof typeof NO_FILTER) => (value: string) => setFilter((f) => ({ ...f, [key]: value }));

  return (
    <div className="space-y-8">
      <div role="group" aria-label="Filter tiket" className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          aria-label="Cari tiket"
          placeholder="Cari nomor, judul, atau organisasi"
          value={filter.q}
          onChange={(e) => pick("q")(e.target.value)}
          className="min-h-11 w-full rounded-[10px] border border-[var(--k-line)] bg-white px-4 text-sm focus:border-[var(--k-petrol)] focus:outline-none sm:w-[300px]"
        />
        <FilterSelect label="Proyek" all="Semua proyek" value={filter.project} options={projects.map((p) => ({ value: p, label: p }))} onChange={pick("project")} />
        <FilterSelect
          label="Prioritas"
          all="Semua prioritas"
          value={filter.priority}
          options={["high", "normal", "low"].map((p) => ({ value: p, label: priorityLabel(p) }))}
          onChange={pick("priority")}
        />
        {filtered && <ResetFilterButton onClick={() => setFilter(NO_FILTER)} />}
      </div>

      {message && (
        <p className="rounded-[10px] border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{message}</p>
      )}

      <section>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 className="text-[22px] font-bold tracking-[-0.02em]">Menunggu distribusi</h2>
          <span className="text-sm text-[var(--k-muted)]">Pilih divisi, lalu sistem memilih PIC di divisi itu.</span>
        </div>
        {waiting.length === 0 ? (
          <p className={cn(SURFACE, "mt-4 px-5 py-8 text-[var(--k-muted)]")}>{filtered && data.waiting.length > 0 ? "Tidak ada tiket yang cocok." : "Semua tiket sudah didistribusikan."}</p>
        ) : (
          <div className="mt-4 flex flex-col gap-4">
            {waiting.map((t) => {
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
                  {!outside && t.product_name && t.product_team && (
                    <p className="mt-0.5 text-[13.5px] text-[var(--k-muted)]">{`Produk ${t.product_name}, biasanya ditangani ${t.product_team.name}.`}</p>
                  )}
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
                    <button
                      type="button"
                      aria-label={`Lihat detail ${label}`}
                      className={cn(DETAIL_BTN, "sm:ml-auto")}
                      onClick={() => setPreview({ ...t, product: t.product_name, productTeam: t.product_team?.name })}
                    >
                      Lihat detail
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
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--k-line)] pb-3">
          <h2 className="text-[22px] font-bold tracking-[-0.02em]">{`Sudah didistribusikan · ${done.length}`}</h2>
          <select
            aria-label="Rentang riwayat"
            value={doneDays}
            onChange={(e) => onDoneDaysChange?.(Number(e.target.value))}
            className="min-h-11 rounded-[10px] border border-[var(--k-line)] bg-white px-3 text-sm font-medium focus:border-[var(--k-petrol)] focus:outline-none"
          >
            {DONE_RANGES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
        {done.length === 0 ? (
          <p className="py-5 text-[var(--k-muted)]">{filtered ? "Tidak ada tiket yang cocok." : "Belum ada tiket yang Anda distribusikan di rentang ini."}</p>
        ) : (
          <ul>
            {done.map((d) => {
              const label = d.ticket_number ?? `#${d.ticket_id}`;
              const handledBy = `${d.team ?? "–"} · ${d.pic ? `PIC ${d.pic}` : "Menunggu anggota tersedia"}`;
              return (
                <li key={d.ticket_id} className="flex flex-col gap-3 border-b border-[var(--k-line)] py-4 last:border-b-0 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <Link href={`/portal/tickets/${d.ticket_id}`} className="break-words font-bold text-[var(--k-ink)] hover:text-[var(--k-petrol)] hover:underline">
                      {d.subject ?? "–"}
                    </Link>
                    <p className="mt-0.5 text-[13.5px] text-[var(--k-muted)]">
                      {[label, d.organization, d.project, d.distributed_at && doneAt(d.distributed_at)].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <span className="text-sm font-medium text-[var(--k-ink)]">{handledBy}</span>
                  <button
                    type="button"
                    aria-label={`Lihat detail ${label}`}
                    className={cn(DETAIL_BTN, "self-start sm:self-auto")}
                    onClick={() => setPreview({ ...d, id: d.ticket_id, subject: d.subject ?? label, handledBy })}
                  >
                    Lihat detail
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <p className="text-xs text-[var(--k-muted)]">Tiket proyek Anda masuk ke sini dulu. Setelah Anda memilih divisi, sistem memilih PIC yang paling sedikit memegang tiket.</p>

      <TicketPreviewPanel target={preview} onClose={() => setPreview(null)} />
    </div>
  );
}
