"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import TicketTrack from "@/components/portal/TicketTrack";
import { ticketStage } from "@/lib/ticket-stage";
import { cn } from "@/lib/utils";
import {
  getInternalOptions,
  listInternalTickets,
  type InternalOptions,
  type InternalScope,
  type InternalTicketRow,
} from "@/lib/internal-tickets";

const TABS: { scope: InternalScope; label: string; targetOnly?: boolean }[] = [
  { scope: "assigned", label: "Ditugaskan ke saya", targetOnly: true },
  { scope: "mine", label: "Tiket yang saya buat" },
  { scope: "division", label: "Semua tiket internal divisi saya" },
];

/** Tahap 3 langkah dari status + PIC (sama dengan beranda). */
const stageOf = (t: InternalTicketRow) => ticketStage({ status: t.status, assigned_to: t.assignee_name ? 1 : null });

/** Tiket Internal (redesign §6.10): aksen ungu, jalur status ungu, tanda pelapor + divisi. */
export default function InternalTicketsPage() {
  const [scope, setScope] = useState<InternalScope>("mine");
  const [rows, setRows] = useState<InternalTicketRow[]>([]);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [opts, setOpts] = useState<InternalOptions | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Ganti tab selalu mulai dari halaman pertama.
  function changeScope(next: InternalScope) {
    setScope(next);
    setPage(1);
  }

  useEffect(() => {
    getInternalOptions()
      .then((o) => {
        setOpts(o);
        // Anggota tim tujuan (RND) menangani tiket: buka "Ditugaskan ke saya".
        if (o?.is_target_member) changeScope("assigned");
      })
      .catch(() => setOpts(null));
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    listInternalTickets(scope, page)
      .then((r) => {
        if (!alive) return;
        setRows(r.data);
        setLastPage(r.last_page);
        setTotal(r.total);
      })
      .catch((e) => alive && setError(e?.message ?? "Gagal memuat tiket internal"))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [scope, page]);

  const target = opts?.target_team?.name;
  const stages = rows.map(stageOf);
  const working = stages.filter((s) => s === "dikerjakan").length;
  const done = stages.filter((s) => s === "selesai").length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-[-0.035em] text-[var(--k-ink)]">Tiket Internal</h1>
          <p className="mt-2 text-[var(--k-muted)]">
            Laporkan bug di produk milik Viriya ke {target ?? "tim tujuan"}. Tiket internal tidak terlihat oleh customer.
          </p>
        </div>
        <Link
          href="/portal/internal-tickets/new"
          className="inline-flex items-center gap-2 rounded-[10px] bg-[var(--k-violet,#6d4fc2)] px-4 py-2.5 font-semibold text-white hover:opacity-90"
        >
          <Plus className="size-4" />
          {target ? `Buat tiket ke ${target}` : "Buat tiket internal"}
        </Link>
      </div>

      <div className="flex flex-wrap gap-2">
        {TABS.filter((t) => !t.targetOnly || opts?.is_target_member).map((t) => {
          const active = scope === t.scope;
          return (
            <button
              key={t.scope}
              type="button"
              aria-pressed={active}
              onClick={() => changeScope(t.scope)}
              className={cn(
                "rounded-full border px-4 py-2 text-sm font-semibold transition-colors",
                active
                  ? "border-[var(--k-violet,#6d4fc2)] bg-[var(--k-violet-2,#efeafb)] text-[var(--k-violet,#6d4fc2)]"
                  : "border-[var(--k-line)] bg-white text-[var(--k-muted)] hover:text-[var(--k-ink)]",
              )}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      <div className="border-t-2 border-[var(--k-ink)]">
        {loading ? (
          <p className="py-8 text-[var(--k-muted)]">Memuat…</p>
        ) : rows.length === 0 ? (
          <p className="py-8 text-[var(--k-muted)]">Belum ada tiket internal.</p>
        ) : (
          rows.map((t, i) => (
            <div key={t.id} className="grid items-center gap-5 border-b border-[var(--k-line)] py-5 md:grid-cols-[minmax(0,1fr)_270px_112px]">
              <div className="flex min-w-0 flex-col gap-1">
                <span className="break-words text-base font-bold">{t.subject}</span>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13.5px] text-[var(--k-muted)]">
                  <span className="font-mono text-xs">{t.ticket_number}</span>
                  <span>·</span>
                  <span>{t.product_name ?? "-"}</span>
                  <span>·</span>
                  <span>PIC</span>
                  {t.assignee_name ? <span className="font-semibold text-[var(--k-ink)]">{t.assignee_name}</span> : <span>dipilih otomatis</span>}
                </span>
                <span className="flex flex-wrap items-center gap-2 text-[13px]">
                  <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sky-700">
                    {t.reporter_team ? `Pelapor · ${t.reporter_team}` : "Pelapor"}
                  </span>
                  <span className="text-[var(--k-muted)]">{t.reporter_name ?? "-"}</span>
                </span>
              </div>
              <TicketTrack stage={stages[i]} tone="violet" />
              <Link
                href={`/portal/tickets/${t.id}`}
                className="whitespace-nowrap rounded-[10px] border border-[var(--k-violet,#6d4fc2)] px-4 py-2.5 text-center font-semibold text-[var(--k-violet,#6d4fc2)] hover:bg-[var(--k-violet-2,#efeafb)]"
              >
                Detail tiket
              </Link>
            </div>
          ))
        )}
      </div>

      {lastPage > 1 && (
        <div className="flex items-center justify-between gap-3 text-sm">
          <button
            type="button"
            disabled={loading || page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="rounded-[10px] border border-[var(--k-line)] px-4 py-2 font-semibold disabled:opacity-40"
          >
            Sebelumnya
          </button>
          <span className="tabular-nums text-[var(--k-muted)]">{`Halaman ${page} dari ${lastPage}`}</span>
          <button
            type="button"
            disabled={loading || page >= lastPage}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-[10px] border border-[var(--k-line)] px-4 py-2 font-semibold disabled:opacity-40"
          >
            Berikutnya
          </button>
        </div>
      )}

      {!loading && rows.length > 0 && (
        <p className="rounded-[14px] bg-[var(--k-violet-2,#efeafb)] px-5 py-4 font-semibold tabular-nums text-[var(--k-violet,#6d4fc2)]">
          {/* Jumlah tiket dari server; dikerjakan/selesai hanya bisa dihitung dari baris yang tampil. */}
          {lastPage > 1
            ? `${total} tiket · di halaman ini ${working} dikerjakan · ${done} selesai`
            : `${total} tiket · ${working} dikerjakan · ${done} selesai`}
        </p>
      )}
    </div>
  );
}
