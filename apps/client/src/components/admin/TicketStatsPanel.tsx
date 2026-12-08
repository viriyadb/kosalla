"use client";

import React, { useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import { getOrganizations } from "@/lib/organizations";
import { durationHours, getTicketStats, niceScale, openTrendSentence, type StatsBucket, type StatsFilter, type StatsRange, type TicketStats } from "@/lib/ticket-stats";
import { cn } from "@/lib/utils";

const RANGES: Array<[StatsRange, string]> = [
  ["d30", "30 hari"],
  ["m6", "6 bulan"],
  ["m12", "12 bulan"],
  ["all", "Semua"],
];
const UNIT = { d: "Tanggal", w: "Minggu", m: "Bulan" } as const;
const IN_CLR = "#0d9488";
const OUT_CLR = "#6366f1";

function TrendChart({ buckets }: { buckets: StatsBucket[] }) {
  const W = 720;
  const H = 240;
  const m = { l: 34, r: 12, t: 12, b: 26 };
  const iw = W - m.l - m.r;
  const ih = H - m.t - m.b;
  const n = buckets.length;
  const { step, top } = niceScale(Math.max(0, ...buckets.map((b) => Math.max(b.in, b.out))));
  const X = (i: number) => m.l + (n <= 1 ? iw / 2 : (iw * i) / (n - 1));
  const Y = (v: number) => m.t + ih - (ih * v) / top;
  const ticks: number[] = [];
  for (let v = 0; v <= top; v += step) ticks.push(v);
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 64))));
  const line = (key: "in" | "out") => buckets.map((b, i) => `${i === 0 ? "M" : "L"}${X(i).toFixed(1)},${Y(b[key]).toFixed(1)}`).join(" ");

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Grafik tiket masuk dan selesai">
      {ticks.map((v) => (
        <g key={v}>
          <line x1={m.l} x2={W - m.r} y1={Y(v)} y2={Y(v)} stroke="#e2e8f0" strokeWidth={1} />
          <text x={m.l - 8} y={Y(v) + 4} textAnchor="end" fontSize={11} fill="#64748b">{v}</text>
        </g>
      ))}
      {buckets.map((b, i) =>
        (n - 1 - i) % every === 0 ? (
          <text key={b.start} x={X(i)} y={H - 6} textAnchor="middle" fontSize={11} fill="#64748b">{b.label}</text>
        ) : null
      )}
      <path d={line("in")} fill="none" stroke={IN_CLR} strokeWidth={2} />
      <path d={line("out")} fill="none" stroke={OUT_CLR} strokeWidth={2} />
      {buckets.map((b, i) => (
        <g key={`p-${b.start}`}>
          <circle cx={X(i)} cy={Y(b.in)} r={n > 60 ? 1.5 : 3} fill={IN_CLR}>
            <title>{`${b.label}: masuk ${b.in}, selesai ${b.out}`}</title>
          </circle>
          <circle cx={X(i)} cy={Y(b.out)} r={n > 60 ? 1.5 : 3} fill={OUT_CLR} />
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
  const rangeLabel = filter.range === "custom" ? `${filter.from} s.d. ${filter.to}` : RANGES.find(([k]) => k === filter.range)?.[1] ?? "";
  const maxProd = Math.max(1, ...(data?.products ?? []).map((p) => p.in));

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Statistik tiket</h2>
          <p className="text-xs text-slate-500">Hari dihitung WIB. Tiket selesai = tiket yang ditutup di rentang itu.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="sr-only" htmlFor="stats-org">Organisasi</label>
          <select
            id="stats-org"
            className="rounded-md border border-slate-200 px-2 py-1.5"
            value={filter.organizationId ?? ""}
            onChange={(e) => update({ organizationId: e.target.value ? Number(e.target.value) : undefined })}
          >
            <option value="">Semua organisasi</option>
            {orgs.map((o) => (
              <option key={o.id} value={o.id}>{o.name}</option>
            ))}
          </select>
          <div className="flex gap-1">
            {RANGES.map(([k, l]) => (
              <button
                key={k}
                type="button"
                aria-pressed={filter.range === k}
                onClick={() => {
                  setAskDates(false);
                  update({ range: k, from: undefined, to: undefined });
                }}
                className={cn("rounded-md px-2.5 py-1 text-xs font-semibold", filter.range === k ? "bg-slate-900 text-white" : "text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50")}
              >
                {l}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={filter.range === "custom"}
              onClick={() => setAskDates((v) => !v)}
              className={cn("rounded-md px-2.5 py-1 text-xs font-semibold", filter.range === "custom" ? "bg-slate-900 text-white" : "text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50")}
            >
              Pilih tanggal
            </button>
          </div>
        </div>
      </div>

      {askDates && (
        <div className="flex flex-wrap items-end gap-2 text-sm">
          <label className="text-xs text-slate-600">
            Dari
            <input type="date" aria-label="Dari" className="ml-1 rounded-md border border-slate-200 px-2 py-1" value={dates.from} onChange={(e) => setDates((d) => ({ ...d, from: e.target.value }))} />
          </label>
          <label className="text-xs text-slate-600">
            Sampai
            <input type="date" aria-label="Sampai" className="ml-1 rounded-md border border-slate-200 px-2 py-1" value={dates.to} onChange={(e) => setDates((d) => ({ ...d, to: e.target.value }))} />
          </label>
          <button
            type="button"
            disabled={!dates.from || !dates.to}
            onClick={() => update({ range: "custom", from: dates.from, to: dates.to })}
            className="rounded-md bg-teal-600 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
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

      {error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      {!data ? (
        !error && <Loader2 className="size-5 animate-spin text-slate-400" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              [`Tiket masuk, ${rangeLabel}`, data.summary.in],
              [`Tiket selesai, ${rangeLabel}`, data.summary.out],
              ["Masih open sekarang", data.summary.open_now],
              ["Rata-rata penyelesaian", durationHours(data.summary.avg_resolution_hours)],
            ].map(([l, v]) => (
              <div key={String(l)} className="rounded-xl border border-slate-200 p-3">
                <p className="text-xs text-slate-500">{l}</p>
                <p className="text-xl font-bold tabular-nums text-slate-900">{v}</p>
              </div>
            ))}
          </div>

          <p className="text-sm text-slate-700">
            {data.from} s.d. {data.to}: masuk <b>{data.summary.in}</b>, selesai <b>{data.summary.out}</b>. {openTrendSentence(data.summary.in, data.summary.out)}
          </p>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-800">
                Tiket masuk dan selesai
                <span className="ml-3 text-xs font-normal text-slate-500">
                  <span style={{ color: IN_CLR }}>●</span> Masuk <span className="ml-2" style={{ color: OUT_CLR }}>●</span> Selesai
                </span>
              </h3>
              <button type="button" onClick={() => setTrendTable((v) => !v)} className="text-xs font-semibold text-teal-700 hover:underline">
                {trendTable ? "Lihat tren sebagai grafik" : "Lihat tren sebagai tabel"}
              </button>
            </div>
            {trendTable ? (
              <div className="max-h-80 overflow-y-auto">
                <table aria-label="Tiket masuk dan selesai" className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-slate-500">
                      <th className="py-1">{UNIT[data.granularity]}</th>
                      <th className="py-1 text-right">Masuk</th>
                      <th className="py-1 text-right">Selesai</th>
                      <th className="py-1 text-right">Selisih</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.buckets.map((b) => (
                      <tr key={b.start} className="border-t border-slate-100">
                        <td className="py-1">{b.start === b.end ? b.label : `${b.start} – ${b.end}`}{b.partial ? " (sebagian)" : ""}</td>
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
              <p className="text-xs text-slate-500">{data.granularity === "w" ? "Minggu" : "Bulan"} pertama atau terakhir hanya sebagian, jadi angkanya lebih kecil. Rinciannya ada di tabel.</p>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-800">Tiket per produk</h3>
              <button type="button" onClick={() => setProdTable((v) => !v)} className="text-xs font-semibold text-teal-700 hover:underline">
                {prodTable ? "Lihat produk sebagai grafik" : "Lihat produk sebagai tabel"}
              </button>
            </div>
            <p className="text-xs text-slate-500">Tiket masuk di rentang ini. Klik produk untuk melihat trennya saja.</p>
            {data.products.length === 0 ? (
              <p className="text-sm text-slate-500">Belum ada tiket di rentang ini.</p>
            ) : prodTable ? (
              <table aria-label="Tiket per produk" className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-500">
                    <th className="py-1">Produk</th>
                    <th className="py-1 text-right">Tiket masuk</th>
                    <th className="py-1 text-right">Masih open</th>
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
              <ul className="space-y-1.5">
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
                        className={cn("grid w-full grid-cols-[minmax(8rem,14rem)_1fr] items-center gap-3 rounded-md px-1 py-0.5 text-left text-sm hover:bg-slate-50", sel && "bg-teal-50")}
                      >
                        <span className="truncate text-slate-700">{p.name}</span>
                        <span className="flex items-center gap-2">
                          <span className="h-3 rounded-sm bg-teal-500" style={{ width: `${(p.in / maxProd) * 100}%` }} />
                          <span className="text-xs tabular-nums text-slate-600">{p.in}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}
