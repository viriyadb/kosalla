"use client";

import React, { useState } from "react";
import { BookOpen, Loader2 } from "lucide-react";
import { getTicketArticle, type KbArticleBody, type KbCardArticle } from "@/lib/kb-insert";

/** Kartu artikel KB di balasan (fitur 21): dibaca langsung di halaman tiket. */
export default function KbArticleCard({ ticketId, article }: { ticketId: number | string; article: KbCardArticle }) {
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState<KbArticleBody | null>(null);
  const [error, setError] = useState("");

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next && !body) {
      setError("");
      getTicketArticle(ticketId, article.id)
        .then(setBody)
        .catch((e) => setError(e instanceof Error ? e.message : "Gagal memuat artikel."));
    }
  }

  return (
    <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2">
          <BookOpen className="mt-0.5 size-4 shrink-0 text-teal-600" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900">{article.title}</p>
            <p className="text-xs text-slate-500">Artikel Knowledge Base{article.product_name ? ` · ${article.product_name}` : ""}</p>
          </div>
        </div>
        <button type="button" onClick={toggle} className="shrink-0 rounded-lg border border-teal-300 bg-white px-2.5 py-1 text-xs font-semibold text-teal-700 hover:bg-teal-50">
          {open ? "Tutup artikel" : "Baca artikel"}
        </button>
      </div>
      {open && (
        <div className="mt-3 border-t border-teal-100 pt-3">
          {error ? (
            <p className="text-xs text-rose-600">{error}</p>
          ) : !body ? (
            <Loader2 className="size-4 animate-spin text-slate-400" />
          ) : (
            // Isi artikel KB ditulis dan ditinjau staf Viriya (alur KB yang sudah ada).
            <div className="prose prose-sm max-w-none text-slate-800" dangerouslySetInnerHTML={{ __html: body.body_html }} />
          )}
        </div>
      )}
    </div>
  );
}
