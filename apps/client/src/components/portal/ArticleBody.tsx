"use client";

import React, { useLayoutEffect, useMemo, useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * Isi artikel (HTML yang sudah dibersihkan server). Setelah digambar: tabel dibungkus supaya
 * hanya tabelnya yang bergulir ke samping, dan h1 di dalam isi dibaca sebagai judul tingkat 2
 * karena h1 halaman adalah judul artikelnya. Dikerjakan di DOM, bukan dengan mengganti teks HTML.
 */
export default function ArticleBody({ html, className }: { html: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  // Objek yang sama selama html sama, supaya React tidak menulis ulang isi (dan menghapus pembungkus tabel).
  const inner = useMemo(() => ({ __html: html }), [html]);

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    root.querySelectorAll("h1").forEach((h) => h.setAttribute("aria-level", "2"));
    root.querySelectorAll("table").forEach((table) => {
      if (table.parentElement?.hasAttribute("data-table-scroll")) return;
      const box = document.createElement("div");
      box.className = "overflow-x-auto";
      box.setAttribute("data-table-scroll", "");
      table.replaceWith(box);
      box.append(table);
    });
  }, [html]);

  return <div ref={ref} className={cn("kb-content", className)} dangerouslySetInnerHTML={inner} />;
}
