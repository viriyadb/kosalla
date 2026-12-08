"use client";

import React, { useState } from "react";
import { BookOpen, Loader2, X } from "lucide-react";
import { MAX_ARTICLES, getKbCandidates, usesLabel, type KbCandidate } from "@/lib/kb-insert";

/**
 * Tombol "Sisipkan artikel KB" di balasan ke customer (fitur 21). Saat dibuka
 * menampilkan saran dari subject tiket; kotak cari untuk mencari judul.
 */
export default function KbInsertPicker({
  ticketId,
  selected,
  onChange,
}: {
  ticketId: number | string;
  selected: KbCandidate[];
  onChange: (next: KbCandidate[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [searched, setSearched] = useState("");
  const [rows, setRows] = useState<KbCandidate[] | null>(null);
  const [error, setError] = useState("");
  const full = selected.length >= MAX_ARTICLES;

  function load(query: string) {
    setRows(null);
    setError("");
    setSearched(query);
    getKbCandidates(ticketId, query)
      .then(setRows)
      .catch((e) => setError(e instanceof Error ? e.message : "Gagal memuat artikel."));
  }

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next) load("");
  }

  function pick(a: KbCandidate) {
    onChange([...selected, a]);
    setOpen(false);
    setQ("");
  }

  const options = (rows ?? []).filter((r) => !selected.some((s) => s.id === r.id));

  return (
    <div className="space-y-2">
      {selected.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {selected.map((a) => (
            <li key={a.id} className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-2 py-1 text-xs text-teal-800">
              <BookOpen className="size-3.5" />
              <span className="font-medium">{a.title}</span>
              <button type="button" aria-label={`Lepas ${a.title}`} onClick={() => onChange(selected.filter((s) => s.id !== a.id))} className="rounded p-0.5 hover:bg-teal-100">
                <X className="size-3" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {!full && (
        <div className="relative">
          <button
            type="button"
            aria-expanded={open}
            onClick={toggle}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <BookOpen className="size-3.5" /> Sisipkan artikel KB
          </button>

          {open && (
            <div className="absolute left-0 bottom-full z-20 mb-2 w-[min(26rem,calc(100vw-2rem))] rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  load(q);
                }}
              >
                <input
                  type="search"
                  aria-label="Cari artikel"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Cari judul artikel, lalu Enter"
                  className="mb-2 w-full rounded-md border border-slate-200 px-2 py-1.5 text-sm outline-none focus:border-teal-400"
                />
              </form>
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                {searched ? `Hasil untuk "${searched}"` : "Saran dari subject tiket"}
              </p>
              {error ? (
                <p className="py-2 text-xs text-rose-600">{error}</p>
              ) : rows === null ? (
                <Loader2 className="m-2 size-4 animate-spin text-slate-400" />
              ) : options.length === 0 ? (
                <p className="py-2 text-xs text-slate-500">Tidak ada artikel yang cocok. Coba cari judulnya.</p>
              ) : (
                <ul className="max-h-60 space-y-1 overflow-y-auto">
                  {options.map((a) => (
                    <li key={a.id}>
                      <button
                        type="button"
                        aria-label={`Sisipkan ${a.title}`}
                        onClick={() => pick(a)}
                        className="w-full rounded-md px-2 py-1.5 text-left hover:bg-teal-50"
                      >
                        <span className="block text-sm font-medium text-slate-900">{a.title}</span>
                        <span className="block text-xs text-slate-500">
                          {a.product_name ?? "–"} · {usesLabel(a.uses)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
