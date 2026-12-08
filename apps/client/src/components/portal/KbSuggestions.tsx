"use client";

import React, { useEffect, useRef, useState } from "react";
import { BookOpen } from "lucide-react";
import { fetchKbSuggestions, highlightParts, type KbSuggestion } from "@/lib/kb-suggest";

/**
 * Saran artikel KB di bawah Subject tiket baru (fitur 12). Dicari 400 ms setelah
 * berhenti mengetik; respons lama yang datang belakangan diabaikan.
 */
/** Kata kunci yang cocok ditandai kuning, di judul maupun cuplikan isi. */
function Highlighted({ text, keywords }: { text: string; keywords: string[] }) {
  return (
    <>
      {highlightParts(text, keywords).map((p, i) =>
        p.hit ? (
          <mark key={i} className="rounded bg-yellow-300 px-0.5 font-semibold text-slate-900">
            {p.text}
          </mark>
        ) : (
          <React.Fragment key={i}>{p.text}</React.Fragment>
        ),
      )}
    </>
  );
}

export function KbSuggestions({ subject, onSolved }: { subject: string; onSolved: () => void }) {
  const [items, setItems] = useState<KbSuggestion[]>([]);
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);
  const latest = useRef(0);

  useEffect(() => {
    const id = ++latest.current;
    const timer = setTimeout(async () => {
      const res = await fetchKbSuggestions(subject);
      if (id === latest.current) setItems(res);
    }, 400);
    return () => clearTimeout(timer);
  }, [subject]);

  if (items.length === 0 || dismissedFor === subject) return null;

  return (
    <div className="mt-3 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <p className="text-sm font-semibold text-slate-700">Mungkin ini membantu</p>
      {items.map((a) => (
        <div key={a.id} className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-800">
              <Highlighted text={a.title} keywords={a.keywords} />
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {a.product_name ? `${a.product_name} · ` : ""}
              <Highlighted text={a.excerpt} keywords={a.keywords} />
            </p>
          </div>
          <a
            href={`/portal/tutorial/${a.slug}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-700 transition-colors hover:border-teal-300 hover:bg-teal-100"
          >
            <BookOpen className="size-3.5" aria-hidden />
            Baca artikel
          </a>
        </div>
      ))}
      <div className="flex flex-wrap gap-2 pt-1">
        <button
          type="button"
          onClick={onSolved}
          className="rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
        >
          Masalah saya selesai
        </button>
        <button
          type="button"
          onClick={() => setDismissedFor(subject)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
        >
          Tetap buat tiket
        </button>
      </div>
    </div>
  );
}
