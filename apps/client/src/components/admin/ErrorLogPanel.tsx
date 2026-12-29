"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Clock, Download, FileCode2, Loader2, ScrollText, Search, TrendingUp } from "lucide-react";
import { PageHead, SectionCard, StatCard, adminGhostBtn, adminInput } from "@/components/admin/ui";
import {
  KIND_LABEL,
  downloadErrorLog,
  downloadErrorLogs,
  downloadRawLog,
  getErrorLog,
  listErrorLogs,
  type ErrorKind,
  type ErrorLogDetail,
  type ErrorLogList,
  type ErrorRange,
} from "@/lib/error-logs";
import { cn } from "@/lib/utils";

const RANGES: Array<[ErrorRange, string]> = [[1, "Hari ini"], [7, "7 hari terakhir"], [30, "30 hari terakhir"]];

/** "2026-12-08T03:12:05Z" → "08 Des 10.12" (WIB). */
export function wibShort(iso: string): string {
  return new Date(iso).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).replace(",", "");
}

function todayWib(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
}

function Detail({ id }: { id: number }) {
  const [d, setD] = useState<ErrorLogDetail | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    getErrorLog(id).then(setD).catch((e) => setError(e instanceof Error ? e.message : "Gagal memuat detail."));
  }, [id]);

  if (error) return <p className="px-3 pb-3 text-sm text-rose-600">{error}</p>;
  if (!d) return <Loader2 className="mx-3 mb-3 size-4 animate-spin text-slate-400" />;

  const kv: Array<[string, React.ReactNode, boolean?]> = [
    ["Kode", d.ref, true],
    ["Waktu", `${wibShort(d.created_at)} WIB`],
    ["Jenis", `${d.class} · ${KIND_LABEL[d.kind]}`],
    ["Letak", d.location, true],
    ["Halaman", d.page, true],
    ["User", d.user ?? "–"],
    ["Isian", d.fields.length ? d.fields.join(", ") : "–", true],
    ["Pesan teknis", d.message, true],
  ];

  return (
    <div className="mx-3 mb-3 overflow-hidden rounded-xl border border-slate-200">
      <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-1.5 p-3 text-sm">
        {kv.map(([k, v, mono]) => (
          <React.Fragment key={k}>
            <dt className="text-slate-500">{k}</dt>
            <dd className={cn("min-w-0 break-words text-slate-800", mono && "font-mono text-xs leading-5")}>{v}</dd>
          </React.Fragment>
        ))}
      </dl>
      <pre className="max-h-64 overflow-auto bg-slate-900 p-3 font-mono text-xs leading-5 text-slate-200">{d.trace || "(tidak ada jejak)"}</pre>
      <div className="flex flex-wrap gap-2 border-t border-slate-200 bg-slate-50 px-3 py-2">
        <button type="button" className={adminGhostBtn} onClick={() => downloadErrorLog(d.id)}>
          <Download className="size-3.5" /> Unduh error ini
        </button>
      </div>
    </div>
  );
}

/** Admin → Log Error: error server + database 30 hari terakhir, dicari per kode, diunduh .txt. */
export default function ErrorLogPanel() {
  const [days, setDays] = useState<ErrorRange>(7);
  const [kind, setKind] = useState<ErrorKind | "">("");
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [list, setList] = useState<ErrorLogList | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [rawDate, setRawDate] = useState(todayWib);
  const [error, setError] = useState("");

  // Cari setelah berhenti mengetik sebentar.
  useEffect(() => {
    const t = setTimeout(() => setQ(typed), 300);
    return () => clearTimeout(t);
  }, [typed]);

  const load = useCallback(() => {
    listErrorLogs({ days, q, kind, page })
      .then((r) => {
        setList(r);
        setError("");
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Gagal memuat log error."));
  }, [days, q, kind, page]);

  useEffect(load, [load]);

  const run = (fn: () => Promise<void>) => {
    setError("");
    fn().then(load).catch((e) => setError(e instanceof Error ? e.message : "Unduhan gagal."));
  };

  const resetPage = () => {
    setPage(1);
    setOpenId(null);
  };

  const s = list?.stats;

  return (
    <div className="space-y-6">
      <PageHead
        icon={<ScrollText className="size-5" />}
        title="Log Error"
        subtitle={`Error server dan database yang dialami pengguna, disimpan ${s?.retention_days ?? 30} hari. Cari dengan kode yang dilaporkan pengguna.`}
      />

      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={<AlertTriangle className="size-5" />} tone="rose" value={s ? s.today : "…"} label="Error hari ini" />
        <StatCard icon={<TrendingUp className="size-5" />} tone="amber" value={s ? s.week : "…"} label="7 hari terakhir" />
        <StatCard icon={<FileCode2 className="size-5" />} tone="sky" value={s?.top_file ? `${s.top_file.count}×` : "–"} label={s?.top_file?.file ?? "File terbanyak"} />
        <StatCard icon={<Clock className="size-5" />} tone="teal" value={`${s?.retention_days ?? 30} hari`} label="Disimpan, lalu dihapus otomatis" />
      </div>

      <SectionCard icon={<Search className="size-4" />} title="Cari & filter">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="search"
            aria-label="Cari log error"
            placeholder="Kode error, file, halaman, atau email user"
            className={cn(adminInput, "min-w-0 flex-1 basis-60")}
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value);
              resetPage();
            }}
          />
          <select aria-label="Rentang" className={cn(adminInput, "w-auto")} value={days} onChange={(e) => { setDays(Number(e.target.value) as ErrorRange); resetPage(); }}>
            {RANGES.map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
          <select aria-label="Jenis" className={cn(adminInput, "w-auto")} value={kind} onChange={(e) => { setKind(e.target.value as ErrorKind | ""); resetPage(); }}>
            <option value="">Semua jenis</option>
            <option value="server">{KIND_LABEL.server}</option>
            <option value="database">{KIND_LABEL.database}</option>
          </select>
        </div>
      </SectionCard>

      <SectionCard
        icon={<AlertTriangle className="size-4" />}
        iconTone="rose"
        title="Daftar error"
        subtitle={list ? `${list.meta.total} error` : undefined}
        action={
          <button type="button" className={adminGhostBtn} disabled={!list || list.meta.total === 0} onClick={() => run(() => downloadErrorLogs({ days, q, kind }))}>
            <Download className="size-3.5" /> Unduh hasil filter (.txt)
          </button>
        }
      >
        {!list ? (
          <Loader2 className="mx-auto size-4 animate-spin text-slate-400" />
        ) : list.data.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-400">Tidak ada error yang cocok. Coba hapus pencarian atau perlebar rentang tanggal.</p>
        ) : (
          <div className="space-y-2">
            {list.data.map((e) => {
              const open = openId === e.id;
              return (
                <div key={e.id} className={cn("rounded-xl border", open ? "border-teal-500 ring-1 ring-teal-500" : "border-slate-200")}>
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setOpenId(open ? null : e.id)}
                    className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 p-3 text-left"
                  >
                    <span className="rounded-lg bg-slate-100 px-2 py-1 font-mono text-xs font-medium text-slate-700">{e.ref}</span>
                    <span className="min-w-0">
                      <span className={cn("mb-0.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide", e.kind === "database" ? "bg-amber-50 text-amber-700" : "bg-rose-50 text-rose-700")}>
                        {KIND_LABEL[e.kind]}
                      </span>
                      <span className="block truncate text-sm font-semibold text-slate-900">{e.class}: {e.message}</span>
                      <span className="block truncate font-mono text-xs text-teal-700">{e.location}</span>
                      <span className="block truncate text-xs text-slate-500">{e.page} · {e.user ?? "–"}</span>
                    </span>
                    <span className="whitespace-nowrap text-right text-xs tabular-nums text-slate-500">{wibShort(e.created_at)}</span>
                  </button>
                  {open && <Detail id={e.id} />}
                </div>
              );
            })}
            {list.meta.last_page > 1 && (
              <div className="flex items-center justify-between pt-2 text-sm text-slate-600">
                <button type="button" className={adminGhostBtn} disabled={page <= 1} onClick={() => setPage(page - 1)}>Sebelumnya</button>
                <span>Halaman {list.meta.current_page} dari {list.meta.last_page}</span>
                <button type="button" className={adminGhostBtn} disabled={page >= list.meta.last_page} onClick={() => setPage(page + 1)}>Berikutnya</button>
              </div>
            )}
          </div>
        )}
      </SectionCard>

      <SectionCard icon={<Download className="size-4" />} title="Log mentah & catatan unduhan" subtitle="Log mentah = isi laravel.log pada tanggal itu, termasuk yang tidak tampil di daftar">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <input type="date" aria-label="Tanggal log mentah" className={cn(adminInput, "w-auto")} value={rawDate} max={todayWib()} onChange={(e) => setRawDate(e.target.value)} />
            <button type="button" className={adminGhostBtn} disabled={!rawDate} onClick={() => run(() => downloadRawLog(rawDate))}>
              <Download className="size-3.5" /> Unduh log mentah
            </button>
          </div>
          <div>
            <p className="mb-1 text-sm font-semibold text-slate-800">Unduhan terakhir</p>
            {!list || list.downloads.length === 0 ? (
              <p className="text-xs text-slate-400">Belum ada yang mengunduh.</p>
            ) : (
              <ul className="space-y-1 text-xs text-slate-600">
                {list.downloads.map((d, i) => (
                  <li key={`${d.at}-${i}`}>{wibShort(d.at)} · {d.user} mengunduh <span className="font-mono">{d.file}</span></li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
