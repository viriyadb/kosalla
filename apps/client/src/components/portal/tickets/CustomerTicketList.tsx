"use client";

import { useEffect, useRef, useState } from "react";
import Link from "@/components/NavLink";
import PageTitle from "@/components/portal/PageTitle";
import TicketTrack from "@/components/portal/TicketTrack";
import { activityNote } from "@/lib/portal-home";
import ResetFilterButton from "@/components/portal/tickets/ResetFilterButton";
import FilterSelect from "@/components/portal/tickets/FilterSelect";
import { SURFACE } from "@/lib/surface";
import { CATEGORY_OPTIONS } from "@/lib/ticket-labels";
import { PERIOD_OPTIONS, getCustomerTickets, type CustomerTicketFilters, type CustomerTicketPage, type ListStage } from "@/lib/portal-tickets";
import { cn } from "@/lib/utils";

const CHIPS: { key: ListStage; label: string }[] = [
  { key: "berjalan", label: "Berjalan" },
  { key: "selesai", label: "Selesai" },
  { key: "semua", label: "Semua" },
];

const PRIORITY_OPTIONS = [
  { value: "high", label: "Tinggi" },
  { value: "normal", label: "Normal" },
  { value: "low", label: "Rendah" },
];

const NO_FILTER: CustomerTicketFilters = { period: "", priority: "", category: "" };

/**
 * Tiket saya customer gaya "Lacak tiket" (SPEC 2026-12-18 §6.4): chip tahap, cari, baris
 * dengan jalur 3 tahap + tag proyek. Customer tidak melihat SLA.
 */
export default function CustomerTicketList({ now }: { now?: Date }) {
  const [stage, setStage] = useState<ListStage>("berjalan");
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState(NO_FILTER);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<CustomerTicketPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const loadedQ = useRef(""); // kata cari pada permintaan terakhir
  const today = now ?? new Date();

  useEffect(() => {
    let alive = true;
    // Jeda hanya saat mengetik di kotak cari; membuka halaman, chip, dan saringan langsung dimuat.
    const timer = setTimeout(() => {
      loadedQ.current = q;
      setLoading(true);
      getCustomerTickets({ stage, q, page, ...filter })
        .then((res) => {
          if (!alive) return;
          setData(res);
          setError("");
        })
        .catch((e) => alive && setError(e?.message ?? "Gagal memuat tiket"))
        .finally(() => alive && setLoading(false));
    }, q === loadedQ.current ? 0 : 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [stage, q, page, filter]);

  const filtered = Object.values(filter).some(Boolean);
  const pick = (key: keyof CustomerTicketFilters) => (value: string) => {
    setFilter((f) => ({ ...f, [key]: value }));
    setPage(1);
  };
  const lastPage = data?.last_page ?? 1;

  return (
    <div className="min-w-0">
      <PageTitle
        title="Tiket saya"
        action={
          <Link href="/portal/tickets/new" className="inline-flex rounded-[10px] bg-[var(--k-petrol)] px-4 py-2.5 font-semibold text-white hover:opacity-90">
            Buat tiket
          </Link>
        }
      />

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {CHIPS.map((c) => {
            const active = stage === c.key;
            return (
              <button
                key={c.key}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setStage(c.key);
                  setPage(1);
                }}
                className={cn(
                  "rounded-full border px-4 py-2 text-sm font-semibold transition-colors",
                  active
                    ? "border-[var(--k-petrol)] bg-[var(--k-petrol)] text-white"
                    : "border-[var(--k-line)] bg-white text-[var(--k-ink)] hover:bg-[var(--k-paper)]",
                )}
              >
                {c.label} <span className="tabular-nums">{data?.stage_counts?.[c.key] ?? "…"}</span>
              </button>
            );
          })}
        </div>
        <input
          type="search"
          aria-label="Cari tiket"
          placeholder="Cari nomor atau judul tiket"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          className="w-full rounded-[10px] border border-[var(--k-line)] bg-white px-4 py-2.5 text-sm focus:border-[var(--k-petrol)] focus:outline-none sm:w-[300px]"
        />
      </div>

      <div role="group" aria-label="Filter tiket" className="mt-3 flex flex-wrap items-center gap-2">
        <FilterSelect
          label="Waktu"
          all="Semua waktu"
          value={filter.period}
          options={[...PERIOD_OPTIONS, ...(data?.years ?? []).map((y) => ({ value: `y${y}`, label: `Tahun ${y}` }))]}
          onChange={pick("period")}
        />
        <FilterSelect label="Kategori" all="Semua kategori" value={filter.category} options={CATEGORY_OPTIONS} onChange={pick("category")} />
        <FilterSelect label="Prioritas" all="Semua prioritas" value={filter.priority} options={PRIORITY_OPTIONS} onChange={pick("priority")} />
        {filtered && (
          <ResetFilterButton
            onClick={() => {
              setFilter(NO_FILTER);
              setPage(1);
            }}
          />
        )}
      </div>

      <div className={cn(SURFACE, "mt-5 overflow-hidden")}>
        {error && <p className="px-5 py-4 text-sm text-[var(--k-signal)]">{error}</p>}
        {!data && loading && <p className="px-5 py-8 text-[var(--k-muted)]">Memuat tiket…</p>}
        {data && data.data.length === 0 && <p className="px-5 py-8 text-[var(--k-muted)]">{filtered || q.trim() ? "Tidak ada tiket yang cocok." : "Belum ada tiket."}</p>}
        {data?.data.map((t) => (
          <div key={t.id} className="grid items-center gap-5 border-b border-[var(--k-line)] px-5 py-5 last:border-b-0 md:grid-cols-[minmax(0,1fr)_270px_112px]">
            <div className="flex min-w-0 flex-col gap-1">
              <span className="break-words text-base font-bold">{t.subject}</span>
              <span className="text-[13.5px] text-[var(--k-muted)]">
                {t.ticket_number ?? `#${t.id}`}. {activityNote(t, today)}.
              </span>
              {t.project_info && (
                <span className="mt-0.5 w-fit rounded-md bg-[var(--k-petrol-2)] px-2 py-0.5 text-xs font-semibold text-[var(--k-petrol)]">
                  {t.project_info.name}
                </span>
              )}
            </div>
            <TicketTrack stage={t.stage} />
            <Link
              href={`/portal/tickets/${t.id}`}
              className="whitespace-nowrap rounded-[10px] border border-[var(--k-petrol)] px-4 py-2.5 text-center font-semibold text-[var(--k-petrol)] hover:bg-[var(--k-petrol-2)]"
            >
              Detail tiket
            </Link>
          </div>
        ))}
      </div>

      {lastPage > 1 && (
        <div className="mt-5 flex items-center justify-between gap-3 text-sm">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="min-h-11 rounded-[10px] border border-[var(--k-line)] bg-white px-4 font-semibold disabled:opacity-40"
          >
            Sebelumnya
          </button>
          <span className="tabular-nums text-[var(--k-muted)]">
            Halaman {page} dari {lastPage}
          </span>
          <button
            type="button"
            disabled={page >= lastPage}
            onClick={() => setPage((p) => p + 1)}
            className="min-h-11 rounded-[10px] border border-[var(--k-line)] bg-white px-4 font-semibold disabled:opacity-40"
          >
            Berikutnya
          </button>
        </div>
      )}
    </div>
  );
}
