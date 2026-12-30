"use client";

import { SURFACE } from "@/lib/surface";
import { useEffect, useState } from "react";
import Link from "@/components/NavLink";
import { openSala } from "@/components/portal/home/CustomerHome";
import { getAiCapabilities } from "@/lib/assistant";

const BTN =
  "inline-flex min-h-11 items-center justify-center rounded-[10px] border px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--k-petrol)]";

/** Ajakan di bawah daftar dan artikel Pengetahuan. "Tanya Sala" hanya bila asisten menyala untuk organisasi itu. */
export default function KnowledgeHelp({ title }: { title: string }) {
  const [sala, setSala] = useState(false);

  useEffect(() => {
    let alive = true;
    getAiCapabilities()
      .then((c) => alive && setSala(Boolean(c?.assistant)))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  return (
    <section className={`${SURFACE} flex flex-wrap items-center justify-between gap-4 p-5`}>
      <div className="min-w-0">
        <h2 className="text-base font-bold text-[var(--k-ink)]">{title}</h2>
        <p className="mt-1 text-sm text-[var(--k-muted)]">
          {sala ? "Tanya Sala dulu. Kalau belum terjawab, lanjut buat tiket untuk engineer." : "Buat tiket, engineer kami akan membantu."}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {sala && (
          <button type="button" onClick={() => openSala()} className={`${BTN} border-[#c9bdea] bg-[var(--k-violet-2)] text-[#4a3492] hover:opacity-90`}>
            Tanya Sala
          </button>
        )}
        <Link href="/portal/tickets/new" className={`${BTN} border-[var(--k-petrol)] text-[var(--k-petrol)] hover:bg-[var(--k-petrol-2)]`}>
          Buat tiket
        </Link>
      </div>
    </section>
  );
}
