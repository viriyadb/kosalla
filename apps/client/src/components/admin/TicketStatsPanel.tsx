"use client";

import React, { useEffect, useState } from "react";
import { BarChart3, Building2, CheckCircle2, Clock, Inbox, Loader2, Ticket as TicketIcon, X } from "lucide-react";
import { getOrganizations } from "@/lib/organizations";
import {
  durationHours,
  getTicketStats,
  niceScale,
  openTrendSentence,
  rangeLabel,
  type StatsBucket,
  type StatsFilter,
  type StatsRange,
  type TicketStats,
} from "@/lib/ticket-stats";
import { cn } from "@/lib/utils";
import { StatCard, adminGhostBtn, adminInput, adminPrimaryBtn } from "./ui";

const RANGES: Array<[StatsRange, string]> = [
  ["d30", "30 hari"],
  ["m6", "6 bulan"],
  ["m12", "12 bulan"],
  ["all", "Semua"],
];
const UNIT = { d: "Tanggal", w: "Minggu", m: "Bulan" } as const;
const IN_CLR = "#0d9488"; // teal-600
const OUT_CLR = "#6366f1"; // indigo-500

const pill = (on: boolean) =>
  cn(
    adminGhostBtn,
    on ? "bg-[var(--k-petrol)] text-white hover:bg-[var(--k-petrol)]" : "border-[var(--k-line)] text-[var(--k-ink)]",
  );

/** Grafik garis: masuk (teal) dan selesai (indigo) per hari/minggu/bulan. */
function TrendChart({ buckets }: { buckets: StatsBucket[] }) {
  const W = 760;
  const H = 220;
  const m = { l: 30, r: 12, t: 12, b: 24 };
  const iw = W - m.l - m.r;
  const ih = H - m.t - m.b;
  const n = buckets.length;
  const { step, top } = niceScale(Math.max(0, ...buckets.map((b) => Math.max(b.in, b.out))));
  const X = (i: number) => m.l + (n <= 1 ? iw / 2 : (iw * i) / (n - 1));
  const Y = (v: number) => m.t + ih - (ih * v) / top;
  const ticks: number[] = [];
  for (let v = 0; v <= top; v += step) ticks.push(v);
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 70))));
  const line = (key: "in" | "out") => buckets.map((b, i) => `${i === 0 ? "M" : "L"}${X(i).toFixed(1)},${Y(b[key]).toFixed(1)}`).join(" ");
  const dot = n > 60 ? 1.5 : 2.5;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Grafik tiket masuk dan selesai">
      {ticks.map((v) => (
        <g key={v}>
          <line x1={m.l} x2={W - m.r} y1={Y(v)} y2={Y(v)} stroke="#e2e8f0" strokeWidth={1} strokeDasharray={v === 0 ? undefined : "3 3"} />
          <text x={m.l - 8} y={Y(v) + 3.5} textAnchor="end" fontSize={10} fill="#94a3b8">
            {v}
          </text>
        </g>
      ))}
      {buckets.map((b, i) =>
        (n - 1 - i) % every === 0 ? (
          <text key={`x-${b.start}`} x={X(i)} y={H - 6} textAnchor="middle" fontSize={10} fill="#94a3b8">
            {b.label}
          </text>
        ) : null,
      )}
      <path d={line("in")} fill="none" stroke={IN_CLR} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <path d={line("out")} fill="none" stroke={OUT_CLR} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      {buckets.map((b, i) => (
        <g key={`p-${b.start}`}>
          <title>{`${b.label}${b.partial ? " (sebagian)" : ""}: masuk ${b.in}, selesai ${b.out}`}</title>
          <circle cx={X(i)} cy={Y(b.in)} r={dot} fill={IN_CLR} />
          <circle cx={X(i)} cy={Y(b.out)} r={dot} fill={OUT_CLR} />
        </g>
      ))}
    </svg>
  );
}

/** Statistik tiket (fitur 19): tren masuk vs selesai dan tiket per produk. */
export default function TicketStatsPanel() {
  const [orgs, setOrgs] = useState<Array<{ id: number; name: string }>>([]);
  const [filter, setFilter] = useState<StatsFilter>({ range: "d30" });
  const [dates, setDates] = useState({ from: "", to: "" });
  const [askDates, setAskDates] = useState(false);
  const [data, setData] = useState<TicketStats | null>(null);
  const [error, setError] = useState("");
  const [trendTable, setTrendTable] = useState(false);
  const [prodTable, setProdTable] = useState(false);

  useEffect(() => {
    getOrganizations()
      .then((list) => setOrgs((list ?? []).map((o: { id: number; name: string }) => ({ id: o.id, name: o.name }))))
      .catch(() => setOrgs([]));
  }, []);

  useEffect(() => {
    let alive = true;
    getTicketStats({ range: filter.range, from: filter.from, to: filter.to, organizationId: filter.organizationId, productId: filter.productId })
      .then((d) => {
        if (!alive) return;
        setData(d);
        setError("");
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : "Gagal memuat statistik."));
    return () => {
      alive = false;
    };
  }, [filter]);

  const update = (patch: Partial<StatsFilter>) => setFilter((f) => ({ ...f, ...patch }));
  const product = data?.products.find((p) => (p.id ?? 0) === filter.productId);
  const rangeName = filter.range === "custom" ? "rentang ini" : RANGES.find(([k]) => k === filter.range)?.[1] ?? "";
  const maxProd = Math.max(1, ...(data?.products ?? []).map((p) => p.in));

  return (
    <section className="space-y-5">
      {/* Header: judul + filter, gaya sama dengan bagian dashboard di atasnya */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex size-9 items-center justify-center rounded-lg bg-[var(--k-petrol-2)] text-[var(--k-petrol)]">
            <BarChart3 className="size-5" aria-hidden />
          </div>
          <div>
            <h2 className="text-base font-bold text-[var(--k-ink)]">Statistik tiket</h2>
            <p className="text-xs text-[var(--k-muted)]">Hari dihitung WIB. Tiket selesai = tiket yang ditutup di rentang itu.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Building2 className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--k-muted)]" aria-hidden />
            <label className="sr-only" htmlFor="stats-org">Organisasi</label>
            <select
              id="stats-org"
              className={cn(adminInput, "w-auto max-w-full pl-9 font-semibold")}
              value={filter.organizationId ?? ""}
              onChange={(e) => update({ organizationId: e.target.value ? Number(e.target.value) : undefined })}
            >
              <option value="">Semua organisasi</option>
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </select>
          </div>
          {RANGES.map(([k, l]) => (
            <button
              key={k}
              type="button"
              aria-pressed={filter.range === k}
              onClick={() => {
                setAskDates(false);
                update({ range: k, from: undefined, to: undefined });
              }}
              className={pill(filter.range === k)}
            >
              {l}
            </button>
          ))}
          <button type="button" aria-pressed={filter.range === "custom"} onClick={() => setAskDates((v) => !v)} className={pill(filter.range === "custom")}>
            Pilih tanggal
          </button>
        </div>
      </div>

      {askDates && (
        <div className="flex flex-wrap items-end gap-2 rounded-2xl border border-[var(--k-line)] bg-white p-3 text-sm">
          <label className="text-xs text-[var(--k-muted)]">
            Dari
            <input type="date" aria-label="Dari" className={cn(adminInput, "ml-1 w-auto")} value={dates.from} onChange={(e) => setDates((d) => ({ ...d, from: e.target.value }))} />
          </label>
          <label className="text-xs text-[var(--k-muted)]">
            Sampai
            <input type="date" aria-label="Sampai" className={cn(adminInput, "ml-1 w-auto")} value={dates.to} onChange={(e) => setDates((d) => ({ ...d, to: e.target.value }))} />
          </label>
          <button
            type="button"
            disabled={!dates.from || !dates.to}
            onClick={() => update({ range: "custom", from: dates.from, to: dates.to })}
            className={adminPrimaryBtn}
          >
            Terapkan
          </button>
          <span className="text-xs text-[var(--k-muted)]">Sampai 45 hari tampil per hari, sampai sekitar 6 bulan per minggu, selebihnya per bulan.</span>
        </div>
      )}

      {product && (
        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--k-petrol-2)] pl-4 text-sm text-[var(--k-petrol)]">
          Produk: <b>{product.name}</b>
          <button type="button" aria-label="Hapus filter produk" onClick={() => update({ productId: undefined })} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full hover:bg-white/60">
            <X className="size-4" />
          </button>
        </span>
      )}

      {error && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

      {!data ? (
        !error && <Loader2 className="size-5 animate-spin text-[var(--k-muted)]" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard icon={<Inbox className="size-5" />} tone="teal" value={data.summary.in} label={`Tiket masuk, ${rangeName}`} />
            <StatCard icon={<CheckCircle2 className="size-5" />} tone="blue" value={data.summary.out} label={`Tiket selesai, ${rangeName}`} />
            <StatCard icon={<TicketIcon className="size-5" />} tone="emerald" value={data.summary.open_now} label="Masih terbuka sekarang" />
            <StatCard icon={<Clock className="size-5" />} tone="amber" value={durationHours(data.summary.avg_resolution_hours)} label="Rata-rata penyelesaian" />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* Tren */}
            <div className="min-w-0 rounded-2xl border border-[var(--k-line)] bg-white p-5 lg:col-span-2">
              <div className="mb-1 flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[var(--k-ink)]">Tiket masuk dan selesai</h3>
                  <p className="text-xs text-[var(--k-muted)]">
                    {rangeLabel(data.from, data.to)}: masuk <b>{data.summary.in}</b>, selesai <b>{data.summary.out}</b>. {openTrendSentence(data.summary.in, data.summary.out)}
                  </p>
                </div>
                <button type="button" onClick={() => setTrendTable((v) => !v)} className="min-h-11 text-left text-sm font-semibold text-[var(--k-petrol)] hover:underline">
                  {trendTable ? "Lihat tren sebagai grafik" : "Lihat tren sebagai tabel"}
                </button>
              </div>
              <div className="mb-2 flex gap-4 text-[11px] text-[var(--k-muted)]">
                <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-3 rounded-full" style={{ background: IN_CLR }} /> Masuk</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-3 rounded-full" style={{ background: OUT_CLR }} /> Selesai</span>
              </div>
              {trendTable ? (
                <div className="max-h-72 overflow-y-auto">
                  <table aria-label="Tiket masuk dan selesai" className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs text-[var(--k-muted)]">
                        <th className="py-1 font-medium">{UNIT[data.granularity]}</th>
                        <th className="py-1 text-right font-medium">Masuk</th>
                        <th className="py-1 text-right font-medium">Selesai</th>
                        <th className="py-1 text-right font-medium">Selisih</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.buckets.map((b) => (
                        <tr key={b.start} className="border-t border-[var(--k-line)]">
                          <td className="py-1">{b.start === b.end ? b.label : rangeLabel(b.start, b.end)}{b.partial ? " (sebagian)" : ""}</td>
                          <td className="py-1 text-right tabular-nums">{b.in}</td>
                          <td className="py-1 text-right tabular-nums">{b.out}</td>
                          <td className="py-1 text-right tabular-nums">{b.in - b.out > 0 ? "+" : ""}{b.in - b.out}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <TrendChart buckets={data.buckets} />
              )}
              {data.buckets.some((b) => b.partial) && (
                <p className="mt-2 text-xs text-[var(--k-muted)]">{data.granularity === "w" ? "Minggu" : "Bulan"} pertama atau terakhir hanya sebagian, jadi angkanya lebih kecil. Rinciannya ada di tabel.</p>
              )}
            </div>

            {/* Per produk */}
            <div className="min-w-0 rounded-2xl border border-[var(--k-line)] bg-white p-5">
              <div className="mb-1 flex items-start justify-between gap-2">
                <h3 className="text-sm font-bold text-[var(--k-ink)]">Tiket per produk</h3>
                <button type="button" onClick={() => setProdTable((v) => !v)} className="min-h-11 text-left text-sm font-semibold text-[var(--k-petrol)] hover:underline">
                  {prodTable ? "Lihat produk sebagai grafik" : "Lihat produk sebagai tabel"}
                </button>
              </div>
              <p className="mb-3 text-xs text-[var(--k-muted)]">Tiket masuk di rentang ini. Klik produk untuk melihat trennya saja.</p>
              {data.products.length === 0 ? (
                <p className="text-sm text-[var(--k-muted)]">Belum ada tiket di rentang ini.</p>
              ) : prodTable ? (
                <table aria-label="Tiket per produk" className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-[var(--k-muted)]">
                      <th className="py-1 font-medium">Produk</th>
                      <th className="py-1 text-right font-medium">Masuk</th>
                      <th className="py-1 text-right font-medium">Terbuka</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.products.map((p) => (
                      <tr key={p.id ?? "none"} className="border-t border-[var(--k-line)]">
                        <td className="py-1">{p.name}</td>
                        <td className="py-1 text-right tabular-nums">{p.in}</td>
                        <td className="py-1 text-right tabular-nums">{p.open}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <ul className="space-y-1">
                  {data.products.map((p) => {
                    const id = p.id ?? 0;
                    const sel = filter.productId === id;
                    return (
                      <li key={p.id ?? "none"}>
                        <button
                          type="button"
                          aria-pressed={sel}
                          aria-label={`${p.name}: ${p.in} tiket masuk, ${p.open} masih terbuka`}
                          onClick={() => update({ productId: sel ? undefined : id })}
                          className={cn("min-h-11 w-full rounded-lg px-2 py-1.5 text-left hover:bg-slate-50", sel && "bg-[var(--k-petrol-2)]")}
                        >
                          <span className="flex items-center justify-between text-sm">
                            <span className="truncate text-[var(--k-ink)]">{p.name}</span>
                            <span className="ml-2 tabular-nums text-xs font-semibold text-[var(--k-muted)]">{p.in}</span>
                          </span>
                          <span className="mt-1 block h-2 w-full overflow-hidden rounded-full bg-slate-100">
                            <span className="block h-full rounded-full bg-[var(--k-petrol)]" style={{ width: `${(p.in / maxProd) * 100}%` }} />
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
