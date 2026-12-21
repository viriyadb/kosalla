"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import TicketTrack from "@/components/portal/TicketTrack";
import { activityNote } from "@/lib/portal-home";
import { getCustomerTickets, type CustomerTicketPage, type ListStage } from "@/lib/portal-tickets";
import { cn } from "@/lib/utils";

const CHIPS: { key: ListStage; label: string }[] = [
  { key: "berjalan", label: "Berjalan" },
  { key: "selesai", label: "Selesai" },
  { key: "semua", label: "Semua" },
];

/**
 * Tiket saya customer gaya "Lacak tiket" (SPEC 2026-12-18 §6.4): chip tahap, cari, baris
 * dengan jalur 3 tahap + tag proyek. Customer tidak melihat SLA.
 */
export default function CustomerTicketList({ now }: { now?: Date }) {
  const [stage, setStage] = useState<ListStage>("berjalan");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<CustomerTicketPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const today = now ?? new Date();

  useEffect(() => {
    let alive = true;
    // Jeda singkat supaya mengetik di kotak cari tidak memanggil API tiap huruf.
    const timer = setTimeout(() => {
      setLoading(true);
      getCustomerTickets({ stage, q, page })
        .then((res) => {
          if (!alive) return;
          setData(res);
          setError("");
        })
        .catch((e) => alive && setError(e?.message ?? "Gagal memuat tiket"))
        .finally(() => alive && setLoading(false));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [stage, q, page]);

  const lastPage = data?.last_page ?? 1;

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-[-0.035em] text-[var(--k-ink)]">Tiket saya</h1>
        <Link href="/portal/tickets/new" className="rounded-[10px] bg-[var(--k-petrol)] px-4 py-2.5 font-semibold text-white hover:opacity-90">
          Buat tiket
        </Link>
      </div>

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

      <div className="mt-6 border-t-2 border-[var(--k-ink)]">
        {error && <p className="py-4 text-sm text-[var(--k-signal)]">{error}</p>}
        {!data && loading && <p className="py-8 text-[var(--k-muted)]">Memuat tiket…</p>}
        {data && data.data.length === 0 && <p className="py-8 text-[var(--k-muted)]">Belum ada tiket.</p>}
        {data?.data.map((t) => (
          <div key={t.id} className="grid items-center gap-5 border-b border-[var(--k-line)] py-5 md:grid-cols-[minmax(0,1fr)_270px_112px]">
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
            className="rounded-[10px] border border-[var(--k-line)] px-4 py-2 font-semibold disabled:opacity-40"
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
            className="rounded-[10px] border border-[var(--k-line)] px-4 py-2 font-semibold disabled:opacity-40"
          >
            Berikutnya
          </button>
        </div>
      )}
    </div>
  );
}
