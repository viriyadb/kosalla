"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import TicketTrack from "@/components/portal/TicketTrack";
import { getAiCapabilities } from "@/lib/assistant";
import { activityNote, formatMinutes, getCustomerHome, type CustomerHome as Home } from "@/lib/portal-home";

/** Buka panel Sala (didengar FloatingAssistant). */
export function openSala() {
  window.dispatchEvent(new CustomEvent("kosalla:open-sala"));
}

/**
 * Beranda customer gaya "Lacak tiket" (SPEC 2026-12-18 §6.2): sapaan, kotak Tanya Sala,
 * tiket berjalan dengan jalur 3 tahap, dan kolom kanan. Customer tidak melihat SLA.
 */
export default function CustomerHome({ now }: { now?: Date }) {
  const [data, setData] = useState<Home | null>(null);
  const [error, setError] = useState("");
  const [sala, setSala] = useState(false);
  const today = now ?? new Date();

  useEffect(() => {
    getCustomerHome()
      .then(setData)
      .catch((e) => setError(e?.message ?? "Gagal memuat beranda"));
    getAiCapabilities()
      .then((c) => setSala(Boolean(c?.assistant)))
      .catch(() => setSala(false));
  }, []);

  const dateStr = new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(today);
  const summary = !data
    ? ""
    : data.running_count === 0
      ? "Tidak ada tiket yang sedang berjalan."
      : `${data.running_count} tiket sedang berjalan.`;

  return (
    <div className="grid gap-9 lg:grid-cols-[minmax(0,1fr)_250px]">
      <main className="min-w-0">
        <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-[-0.035em] text-[var(--k-ink)]">
          Halo, {data?.first_name ?? "Anda"}.
        </h1>
        <p className="mt-2 text-[var(--k-muted)]">
          {dateStr}. {summary}
        </p>

        {sala ? (
          <div className="mt-6 flex flex-col gap-4 rounded-[18px] border-[1.5px] border-[var(--k-petrol)] bg-white px-5 py-5">
            <span className="text-2xl font-semibold tracking-[-0.01em] text-[#9aa8aa]">
              Ada kendala apa hari ini? Tanya Sala dulu, mungkin jawabannya sudah ada.
            </span>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-[13.5px] text-[var(--k-muted)]">
                Kalau belum terjawab, percakapannya langsung jadi tiket untuk engineer kami.
              </span>
              <div className="flex gap-2">
                <Link href="/portal/tickets/new" className="rounded-[10px] border border-[var(--k-line)] px-4 py-2.5 font-semibold text-[var(--k-ink)] hover:bg-[var(--k-paper)]">
                  Langsung buat tiket
                </Link>
                <button type="button" onClick={openSala} className="rounded-[10px] bg-[var(--k-petrol)] px-4 py-2.5 font-semibold text-white hover:opacity-90">
                  Tanya Sala
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-6">
            <Link href="/portal/tickets/new" className="inline-flex rounded-[10px] bg-[var(--k-petrol)] px-4 py-2.5 font-semibold text-white hover:opacity-90">
              Buat tiket
            </Link>
          </div>
        )}

        <div className="mt-10 flex items-baseline justify-between border-b-2 border-[var(--k-ink)] pb-2.5">
          <h2 className="text-[22px] font-bold tracking-[-0.02em]">Tiket yang sedang berjalan</h2>
          <Link href="/portal/tickets" className="font-semibold text-[var(--k-petrol)] hover:underline">
            Lihat semua tiket
          </Link>
        </div>

        {error && <p className="mt-4 text-sm text-[var(--k-signal)]">{error}</p>}
        {data && data.running.length === 0 && <p className="py-8 text-[var(--k-muted)]">Belum ada tiket yang berjalan.</p>}
        {data?.running.map((t) => (
          <div key={t.id} className="grid items-center gap-5 border-b border-[var(--k-line)] py-5 md:grid-cols-[minmax(0,1fr)_270px_112px]">
            <div className="flex min-w-0 flex-col gap-1">
              <span className="text-base font-bold">{t.subject}</span>
              <span className="text-[13.5px] text-[var(--k-muted)]">
                {t.ticket_number ?? `#${t.id}`}. {activityNote(t, today)}.
              </span>
            </div>
            <TicketTrack stage={t.stage} />
            <Link
              href={`/portal/tickets/${t.id}`}
              className="whitespace-nowrap rounded-[10px] border border-[var(--k-petrol)] px-4 py-2.5 text-center font-semibold text-[var(--k-petrol)] hover:bg-[var(--k-petrol-2)]"
            >
              Detail tiket
            </Link>
          </div>
        ))}

        {data && (
          <p className="mt-4 text-[var(--k-muted)]">
            {data.done_this_month} tiket selesai bulan ini.{" "}
            <Link href="/portal/tickets" className="font-semibold text-[var(--k-petrol)] hover:underline">
              Lihat riwayat
            </Link>
          </p>
        )}
      </main>

      <aside className="flex flex-col gap-7 pt-1.5">
        <div>
          <span className="block text-[46px] font-extrabold leading-none tracking-[-0.04em] text-[var(--k-petrol)]">
            {data ? formatMinutes(data.avg_first_response_minutes) : "…"}
          </span>
          <span className="mt-2 block leading-normal text-[var(--k-muted)]">
            Rata-rata kami membalas tiket Anda pertama kali, 30 hari terakhir.
          </span>
        </div>
        {data && data.articles.length > 0 && (
          <div className="border-t border-[var(--k-line)] pt-5">
            <h3 className="text-[15px] font-bold">Artikel untuk produk Anda</h3>
            <div className="mt-3 flex flex-col gap-3 font-semibold leading-snug text-[var(--k-petrol)]">
              {data.articles.map((a) => (
                <Link key={a.id} href={`/portal/tutorial/${a.slug}`} className="hover:underline">
                  {a.title}
                </Link>
              ))}
            </div>
            <Link href="/portal/tutorial" className="mt-3.5 block text-[var(--k-muted)] hover:underline">
              Buka Pengetahuan
            </Link>
          </div>
        )}
      </aside>
    </div>
  );
}
