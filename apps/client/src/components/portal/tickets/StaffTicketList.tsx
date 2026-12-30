"use client";

import type { ReactNode } from "react";
import Link from "@/components/NavLink";
import { ChevronLeft, ChevronRight, FileDown } from "lucide-react";
import TicketTrack from "@/components/portal/TicketTrack";
import { formatDurationShort } from "@/lib/dashboard";
import type { ListStage } from "@/lib/portal-tickets";
import { priorityLabel } from "@/lib/priority";
import { SLA_TONE_CLS, slaLabel, type RunningSla } from "@/lib/sla-label";
import { ticketStage, type TicketStage } from "@/lib/ticket-stage";
import { SURFACE } from "@/lib/surface";
import { cn } from "@/lib/utils";

export type StaffTicketRow = {
  id: number;
  ticket_number: string | null;
  subject: string;
  status: string;
  created_at: string;
  closed_at?: string | null;
  assigned_to?: number | null;
  first_response_at?: string | null;
  priority?: string | null;
  organization?: { id: number; name: string } | null;
  inventory_item?: { id: number; name: string } | null;
  inventory_item_name?: string | null;
  category?: string | null;
  stage?: TicketStage;
  /** Hanya dikirim API untuk staf. */
  sla?: RunningSla | null;
  pic_name?: string | null;
};

export type StaffTicketStats = { open: number; closed: number; avgResponseMs: number | null };

export type StaffTicketListProps = {
  /** Baris halaman ini, apa adanya dari API (pencarian dikerjakan server). */
  rows: StaffTicketRow[];
  loading: boolean;
  error: string;
  onRetry: () => void;
  stats: StaffTicketStats;
  statsLoading: boolean;
  statsFailed: boolean;
  stage: ListStage;
  onStageChange: (stage: ListStage) => void;
  organizations: { id: number; name: string }[];
  organizationId: number | "";
  /** Nama organisasi tunggal bila tidak ada pilihan organisasi; "-" = tidak ada. */
  organizationName: string;
  onOrganizationChange: (id: number | "") => void;
  years: number[];
  year: number | "";
  onYearChange: (year: number | "") => void;
  search: string;
  onSearchChange: (q: string) => void;
  page: number;
  lastPage: number;
  total: number;
  perPage: number;
  /** Banyaknya tiket di halaman ini. */
  pageRows: number;
  onPageChange: (page: number) => void;
  onPerPageChange: (n: number) => void;
  canExport: boolean;
  onExport: () => void;
  onReload: () => void;
};

const STAGES: { key: ListStage; label: string }[] = [
  { key: "berjalan", label: "Berjalan" },
  { key: "selesai", label: "Selesai" },
  { key: "semua", label: "Semua" },
];

const HIGH_PRIORITY = ["high", "urgent"];

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--k-petrol)]";
const SECONDARY = `inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[10px] border border-[var(--k-petrol)] bg-white px-4 text-sm font-semibold text-[var(--k-petrol)] hover:bg-[var(--k-petrol-2)] disabled:opacity-60 ${FOCUS}`;
const FIELD = `min-h-11 w-full rounded-[10px] border border-[var(--k-line)] bg-white px-3 text-sm sm:w-[190px] ${FOCUS}`;
const PAGE_BTN = `inline-flex min-h-11 items-center gap-1 rounded-[10px] border border-[var(--k-line)] bg-white px-3 font-semibold hover:bg-[var(--k-petrol-2)] disabled:opacity-40 disabled:hover:bg-white ${FOCUS}`;

function Figure({ value, label }: { value: string; label: string }) {
  return (
    <div className={cn(SURFACE, "px-5 py-4")}>
      <span className="block text-[38px] font-extrabold leading-none tracking-[-0.04em]">{value}</span>
      <span className="text-[var(--k-muted)]">{label}</span>
    </div>
  );
}

/** "17 Des 2026"; kosong bila tanggal tidak terbaca. */
function createdLabel(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return `dibuat ${d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}`;
}

function Row({ t }: { t: StaffTicketRow }) {
  const stage = t.stage ?? ticketStage(t);
  const done = stage === "selesai";
  const sla = slaLabel(t.sla);
  const late = !done && sla.tone === "late";
  const priority = (t.priority ?? "").trim().toLowerCase();
  const product = t.inventory_item?.name || t.inventory_item_name || t.category;
  const created = createdLabel(t.created_at);

  return (
    <Link
      href={`/portal/tickets/${t.id}`}
      className={`group grid items-center gap-5 border-b border-[var(--k-line)] px-5 py-5 last:border-b-0 hover:bg-[var(--k-paper)]/60 md:grid-cols-[minmax(0,1fr)_180px_100px_112px] lg:grid-cols-[minmax(0,1fr)_270px_130px_112px] ${FOCUS}`}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <span className="break-words text-base font-bold">{t.subject}</span>
        <span className="break-words text-[13.5px] text-[var(--k-muted)]">
          {t.organization?.name ? `${t.organization.name} · ` : ""}
          <span>{t.ticket_number ?? `#${t.id}`}</span>
          {product ? ` · ${product}` : ""}
          {created ? ` · ${created}` : ""}. {t.pic_name ? `PIC: ${t.pic_name}` : "Belum ada PIC"}
        </span>
        {HIGH_PRIORITY.includes(priority) && (
          <span className="mt-0.5 w-fit rounded-full bg-[#fbe9e5] px-2.5 py-0.5 text-[13px] font-bold text-[#8f2a18]">
            {`Prioritas ${priorityLabel(priority)}`}
          </span>
        )}
      </div>
      <TicketTrack stage={stage} tone={late ? "late" : "petrol"} />
      <span className={cn("text-[13.5px] font-bold md:text-center", done ? "text-[var(--k-petrol)]" : SLA_TONE_CLS[sla.tone])}>
        {done ? "Selesai" : sla.text}
      </span>
      {/* Seluruh baris sudah tautan; ini penanda yang jelas bahwa tiket bisa dibuka. */}
      <span className="whitespace-nowrap rounded-[10px] border border-[var(--k-petrol)] bg-white px-4 py-2.5 text-center font-semibold text-[var(--k-petrol)] group-hover:bg-[var(--k-petrol-2)]">
        Detail tiket
      </span>
    </Link>
  );
}

/**
 * Daftar tiket staf gaya "Lacak tiket" (SPEC 2026-12-28). Hanya tampilan: pengambilan data,
 * paging, dan perlindungan jawaban terlambat ada di app/portal/tickets/page.tsx.
 */
export default function StaffTicketList(p: StaffTicketListProps) {
  const hasStats = !p.statsLoading && !p.statsFailed;
  const counts: Record<ListStage, number> = {
    berjalan: p.stats.open,
    selesai: p.stats.closed,
    semua: p.stats.open + p.stats.closed,
  };
  const figure = (value: string) => (p.statsLoading ? "…" : p.statsFailed ? "–" : value);

  // Rentang tiket di halaman ini, mis. "26–50 dari 250 tiket".
  const rangeStart = (p.page - 1) * p.perPage + 1;
  const rangeEnd = rangeStart + p.pageRows - 1;

  let body: ReactNode;
  if (p.loading) {
    body = <p className="px-5 py-8 text-[var(--k-muted)]">Memuat tiket…</p>;
  } else if (p.error) {
    body = (
      <div role="alert" className="flex flex-wrap items-center gap-4 px-5 py-6">
        <p className="text-sm text-[var(--k-signal)]">{p.error}</p>
        <button type="button" onClick={p.onRetry} className={SECONDARY}>
          Coba lagi
        </button>
      </div>
    );
  } else if (p.rows.length === 0) {
    body = (
      <p className="px-5 py-8 text-[var(--k-muted)]">{p.search.trim() ? "Tidak ada tiket yang cocok." : "Belum ada tiket."}</p>
    );
  } else {
    body = p.rows.map((t) => <Row key={t.id} t={t} />);
  }

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-[-0.035em] text-[var(--k-ink)]">Tiket</h1>
          <p className="mt-2 text-base text-[var(--k-muted)]">Semua tiket dari organisasi yang Anda tangani.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {p.canExport && (
            <button type="button" onClick={p.onExport} className={SECONDARY}>
              <FileDown aria-hidden className="size-4" />
              Unduh PDF
            </button>
          )}
          <button type="button" onClick={p.onReload} disabled={p.loading} className={SECONDARY}>
            Muat ulang
          </button>
        </div>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <Figure value={figure(String(p.stats.open))} label="Tiket terbuka" />
        <Figure value={figure(String(p.stats.closed))} label="Tiket ditutup" />
        <Figure value={figure(formatDurationShort(p.stats.avgResponseMs))} label="Rata-rata balasan pertama" />
      </div>

      <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Tahap tiket" className="flex flex-wrap gap-2">
          {STAGES.map((s) => {
            const active = p.stage === s.key;
            return (
              <button
                key={s.key}
                type="button"
                aria-pressed={active}
                onClick={() => p.onStageChange(s.key)}
                className={cn(
                  "min-h-11 rounded-full border px-4 text-sm font-semibold tabular-nums transition-colors",
                  FOCUS,
                  active
                    ? "border-[var(--k-petrol)] bg-[var(--k-petrol)] text-white"
                    : "border-[var(--k-line)] bg-white text-[var(--k-ink)] hover:bg-[var(--k-petrol-2)]",
                )}
              >
                {hasStats ? `${s.label} ${counts[s.key]}` : s.label}
              </button>
            );
          })}
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          {p.organizations.length > 0 ? (
            <select
              aria-label="Organisasi"
              className={FIELD}
              value={p.organizationId === "" ? "" : String(p.organizationId)}
              onChange={(e) => p.onOrganizationChange(e.target.value ? Number(e.target.value) : "")}
            >
              <option value="">Semua organisasi</option>
              {p.organizations.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          ) : (
            p.organizationName !== "-" && (
              <span className="inline-flex min-h-11 items-center rounded-[10px] border border-[var(--k-line)] bg-white px-3 text-sm font-medium">
                {p.organizationName}
              </span>
            )
          )}
          <select
            aria-label="Tahun"
            className={FIELD}
            value={p.year === "" ? "" : String(p.year)}
            onChange={(e) => p.onYearChange(e.target.value ? Number(e.target.value) : "")}
          >
            <option value="">Semua tahun</option>
            {p.years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <input
            type="search"
            aria-label="Cari tiket"
            placeholder="Cari nomor atau judul tiket"
            value={p.search}
            onChange={(e) => p.onSearchChange(e.target.value)}
            className={`min-h-11 w-full rounded-[10px] border border-[var(--k-line)] bg-white px-4 text-sm placeholder:text-[var(--k-muted)] sm:w-[260px] ${FOCUS}`}
          />
        </div>
      </div>

      <div className={cn(SURFACE, "mt-5 overflow-hidden")}>{body}</div>

      {/* Tetap terpasang selama memuat; tombolnya hanya dinonaktifkan. */}
      {!p.error && p.pageRows > 0 && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm text-[var(--k-muted)]">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <div className="flex items-center gap-2">
              <label htmlFor="tickets-per-page">Tampilkan</label>
              <select
                id="tickets-per-page"
                className={`min-h-11 rounded-[10px] border border-[var(--k-line)] bg-white px-3 text-[var(--k-ink)] ${FOCUS}`}
                value={p.perPage}
                onChange={(e) => p.onPerPageChange(Number(e.target.value))}
              >
                {[10, 25, 50, 100].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
            <span className="tabular-nums">
              {p.loading ? "Memuat…" : `${rangeStart}–${rangeEnd} dari ${Math.max(p.total, rangeEnd)} tiket`}
            </span>
          </div>
          {p.lastPage > 1 && (
            <div className="flex items-center gap-2 text-[var(--k-ink)]">
              <button
                type="button"
                aria-label="Halaman sebelumnya"
                disabled={p.loading || p.page <= 1}
                onClick={() => p.onPageChange(p.page - 1)}
                className={PAGE_BTN}
              >
                <ChevronLeft aria-hidden className="size-4" />
                Sebelumnya
              </button>
              <span className="whitespace-nowrap tabular-nums text-[var(--k-muted)]">{`${p.page} / ${p.lastPage}`}</span>
              <button
                type="button"
                aria-label="Halaman berikutnya"
                disabled={p.loading || p.page >= p.lastPage}
                onClick={() => p.onPageChange(p.page + 1)}
                className={PAGE_BTN}
              >
                Berikutnya
                <ChevronRight aria-hidden className="size-4" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
