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

const RANGES: Array<[StatsRange, string]> = [
  ["d30", "30 hari"],
  ["m6", "6 bulan"],
  ["m12", "12 bulan"],
  ["all", "Semua"],
];
const UNIT = { d: "Tanggal", w: "Minggu", m: "Bulan" } as const;
const IN_CLR = "#0d9488"; // teal-600
const OUT_CLR = "#6366f1"; // indigo-500

// Gaya sama dengan DashboardOverview (kartu angka berikon).
const TONES: Record<string, string> = {
  slate: "bg-slate-100 text-slate-600",
  emerald: "bg-emerald-50 text-emerald-600",
  teal: "bg-teal-50 text-teal-600",
  indigo: "bg-indigo-50 text-indigo-600",
  amber: "bg-amber-50 text-amber-600",
};

function StatCard({ icon, tone, value, label }: { icon: React.ReactNode; tone: string; value: React.ReactNode; label: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
      <div className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg", TONES[tone] ?? TONES.slate)}>{icon}</div>
      <div className="min-w-0">
        <p className="text-xl font-extrabold leading-tight text-slate-900">{value}</p>
        <p className="truncate text-xs text-slate-500">{label}</p>
      </div>
    </div>
  );
}

const pill = (on: boolean) =>
  cn(
    "inline-flex h-8 items-center rounded-lg border px-3 text-xs font-semibold transition-colors",
    on ? "border-teal-200 bg-teal-50 text-teal-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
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
          <div className="flex size-9 items-center justify-center rounded-lg bg-teal-50 text-teal-600">
            <BarChart3 className="size-5" aria-hidden />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Statistik tiket</h2>
            <p className="text-xs text-slate-500">Hari dihitung WIB. Tiket selesai = tiket yang ditutup di rentang itu.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Building2 className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <label className="sr-only" htmlFor="stats-org">Organisasi</label>
            <select
              id="stats-org"
              className="h-8 appearance-none rounded-lg border border-slate-200 bg-white pl-9 pr-6 text-xs font-semibold text-slate-700 outline-none hover:bg-slate-50 focus:border-teal-400 focus:ring-2 focus:ring-teal-100"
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
        <div className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-white p-3 text-sm">
          <label className="text-xs text-slate-600">
            Dari
            <input type="date" aria-label="Dari" className="ml-1 h-8 rounded-lg border border-slate-200 px-2 text-xs" value={dates.from} onChange={(e) => setDates((d) => ({ ...d, from: e.target.value }))} />
          </label>
          <label className="text-xs text-slate-600">
            Sampai
            <input type="date" aria-label="Sampai" className="ml-1 h-8 rounded-lg border border-slate-200 px-2 text-xs" value={dates.to} onChange={(e) => setDates((d) => ({ ...d, to: e.target.value }))} />
          </label>
          <button
            type="button"
            disabled={!dates.from || !dates.to}
            onClick={() => update({ range: "custom", from: dates.from, to: dates.to })}
            className="inline-flex h-8 items-center rounded-lg bg-teal-600 px-3 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
          >
            Terapkan
          </button>
          <span className="text-xs text-slate-500">Sampai 45 hari tampil per hari, sampai sekitar 6 bulan per minggu, selebihnya per bulan.</span>
        </div>
      )}

      {product && (
        <span className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs text-teal-800">
          Produk: <b>{product.name}</b>
          <button type="button" aria-label="Hapus filter produk" onClick={() => update({ productId: undefined })} className="rounded-full p-0.5 hover:bg-teal-100">
            <X className="size-3" />
          </button>
        </span>
      )}

      {error && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

      {!data ? (
        !error && <Loader2 className="size-5 animate-spin text-slate-400" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard icon={<Inbox className="size-5" />} tone="teal" value={data.summary.in} label={`Tiket masuk, ${rangeName}`} />
            <StatCard icon={<CheckCircle2 className="size-5" />} tone="indigo" value={data.summary.out} label={`Tiket selesai, ${rangeName}`} />
            <StatCard icon={<TicketIcon className="size-5" />} tone="emerald" value={data.summary.open_now} label="Masih open sekarang" />
            <StatCard icon={<Clock className="size-5" />} tone="amber" value={durationHours(data.summary.avg_resolution_hours)} label="Rata-rata penyelesaian" />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* Tren */}
            <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
              <div className="mb-1 flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Tiket masuk dan selesai</h3>
                  <p className="text-xs text-slate-500">
                    {rangeLabel(data.from, data.to)}: masuk <b>{data.summary.in}</b>, selesai <b>{data.summary.out}</b>. {openTrendSentence(data.summary.in, data.summary.out)}
                  </p>
                </div>
                <button type="button" onClick={() => setTrendTable((v) => !v)} className="text-xs font-medium text-teal-600 hover:underline">
                  {trendTable ? "Lihat tren sebagai grafik" : "Lihat tren sebagai tabel"}
                </button>
              </div>
              <div className="mb-2 flex gap-4 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-3 rounded-full" style={{ background: IN_CLR }} /> Masuk</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-3 rounded-full" style={{ background: OUT_CLR }} /> Selesai</span>
              </div>
              {trendTable ? (
                <div className="max-h-72 overflow-y-auto">
                  <table aria-label="Tiket masuk dan selesai" className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs text-slate-500">
                        <th className="py-1 font-medium">{UNIT[data.granularity]}</th>
                        <th className="py-1 text-right font-medium">Masuk</th>
                        <th className="py-1 text-right font-medium">Selesai</th>
                        <th className="py-1 text-right font-medium">Selisih</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.buckets.map((b) => (
                        <tr key={b.start} className="border-t border-slate-100">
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
                <p className="mt-2 text-xs text-slate-500">{data.granularity === "w" ? "Minggu" : "Bulan"} pertama atau terakhir hanya sebagian, jadi angkanya lebih kecil. Rinciannya ada di tabel.</p>
              )}
            </div>

            {/* Per produk */}
            <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-5">
              <div className="mb-1 flex items-start justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">Tiket per produk</h3>
                <button type="button" onClick={() => setProdTable((v) => !v)} className="text-xs font-medium text-teal-600 hover:underline">
                  {prodTable ? "Lihat produk sebagai grafik" : "Lihat produk sebagai tabel"}
                </button>
              </div>
              <p className="mb-3 text-xs text-slate-500">Tiket masuk di rentang ini. Klik produk untuk melihat trennya saja.</p>
              {data.products.length === 0 ? (
                <p className="text-sm text-slate-400">Belum ada tiket di rentang ini.</p>
              ) : prodTable ? (
                <table aria-label="Tiket per produk" className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-slate-500">
                      <th className="py-1 font-medium">Produk</th>
                      <th className="py-1 text-right font-medium">Masuk</th>
                      <th className="py-1 text-right font-medium">Open</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.products.map((p) => (
                      <tr key={p.id ?? "none"} className="border-t border-slate-100">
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
                          aria-label={`${p.name}: ${p.in} tiket masuk, ${p.open} masih open`}
                          onClick={() => update({ productId: sel ? undefined : id })}
                          className={cn("w-full rounded-lg px-2 py-1.5 text-left hover:bg-slate-50", sel && "bg-teal-50")}
                        >
                          <span className="flex items-center justify-between text-sm">
                            <span className="truncate text-slate-700">{p.name}</span>
                            <span className="ml-2 tabular-nums text-xs font-semibold text-slate-600">{p.in}</span>
                          </span>
                          <span className="mt-1 block h-2 w-full overflow-hidden rounded-full bg-slate-100">
                            <span className="block h-full rounded-full bg-teal-500" style={{ width: `${(p.in / maxProd) * 100}%` }} />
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
