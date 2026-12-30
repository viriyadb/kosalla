"use client";

import { useEffect, useState } from "react";
import Link from "@/components/NavLink";
import PageTitle from "@/components/portal/PageTitle";
import TicketTrack from "@/components/portal/TicketTrack";
import { getAiCapabilities } from "@/lib/assistant";
import { SURFACE } from "@/lib/surface";
import { cn } from "@/lib/utils";
import { activityNote, formatMinutes, getCustomerHome, type CustomerHome as Home } from "@/lib/portal-home";

/** Buka panel Sala (didengar FloatingAssistant); `question` langsung dikirim bila terisi. */
export function openSala(question = "") {
  window.dispatchEvent(new CustomEvent("kosalla:open-sala", { detail: { question } }));
}

/**
 * Beranda customer gaya "Lacak tiket" (SPEC 2026-12-18 §6.2): sapaan, kotak Tanya Sala,
 * tiket berjalan dengan jalur 3 tahap, dan kolom kanan. Customer tidak melihat SLA.
 */
export default function CustomerHome({ now }: { now?: Date }) {
  const [data, setData] = useState<Home | null>(null);
  const [error, setError] = useState("");
  const [sala, setSala] = useState(false);
  const [question, setQuestion] = useState("");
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
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
      <main className="min-w-0">
        <PageTitle title={`Halo, ${data?.first_name ?? "Anda"}.`} subtitle={`${dateStr}. ${summary}`} />

        {sala ? (
          <form
            className={cn(SURFACE, "mt-6 flex flex-col gap-3 p-5")}
            onSubmit={(e) => {
              e.preventDefault();
              openSala(question.trim());
              setQuestion("");
            }}
          >
            <label htmlFor="tanya-sala" className="text-xl font-bold tracking-[-0.01em] text-[var(--k-ink)]">
              Ada kendala apa hari ini?
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="tanya-sala"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                maxLength={2000}
                autoComplete="off"
                placeholder="Tulis kendala Anda di sini"
                className="h-12 min-w-0 rounded-[10px] sm:flex-1 border border-[#9cb3b5] bg-white px-4 text-base text-[var(--k-ink)] placeholder:text-[var(--k-muted)] focus:border-[var(--k-petrol)] focus:outline-none focus:ring-2 focus:ring-[var(--k-petrol)]/30"
              />
              <button type="submit" className="h-12 rounded-[10px] bg-[var(--k-petrol)] px-5 font-semibold text-white hover:opacity-90">
                Tanya Sala
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm text-[var(--k-muted)]">
                Dijawab asisten AI kami. Belum terjawab? Lanjut jadi tiket.
              </span>
              <Link
                href="/portal/tickets/new"
                className="inline-flex min-h-11 items-center rounded-[10px] border border-[var(--k-petrol)] px-4 font-semibold text-[var(--k-petrol)] hover:bg-[var(--k-petrol-2)]"
              >
                Langsung buat tiket
              </Link>
            </div>
          </form>
        ) : (
          // Organisasi tanpa asisten AI: tidak ada kata "Sala" sama sekali.
          <div className={cn(SURFACE, "mt-6 flex flex-wrap items-center justify-between gap-4 p-5")}>
            <div className="min-w-0">
              <h2 className="text-xl font-bold tracking-[-0.01em]">Ada kendala? Laporkan ke engineer kami</h2>
              <p className="mt-1 text-sm text-[var(--k-muted)]">Ceritakan masalahnya lewat tiket, lalu pantau sampai selesai di sini.</p>
            </div>
            <Link href="/portal/tickets/new" className="inline-flex h-12 items-center rounded-[10px] bg-[var(--k-petrol)] px-5 font-semibold text-white hover:opacity-90">
              Buat tiket
            </Link>
          </div>
        )}

        <section className={cn(SURFACE, "mt-6 overflow-hidden")}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-[var(--k-line)] px-5 py-4">
            <h2 className="text-[22px] font-bold tracking-[-0.02em]">Tiket yang sedang berjalan</h2>
            <Link href="/portal/tickets" className="font-semibold text-[var(--k-petrol)] hover:underline">
              Lihat semua tiket
            </Link>
          </div>

          {error && <p className="px-5 py-4 text-sm text-[var(--k-signal)]">{error}</p>}
          {data && data.running.length === 0 && <p className="px-5 py-8 text-[var(--k-muted)]">Belum ada tiket yang berjalan.</p>}
          {data?.running.map((t) => (
            <div key={t.id} className="grid items-center gap-5 border-b border-[var(--k-line)] px-5 py-5 last:border-b-0 md:grid-cols-[minmax(0,1fr)_270px_112px]">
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
        </section>

        {data && (
          <p className="mt-4 text-[var(--k-muted)]">
            {data.done_this_month} tiket selesai bulan ini.{" "}
            <Link href="/portal/tickets" className="font-semibold text-[var(--k-petrol)] hover:underline">
              Lihat riwayat
            </Link>
          </p>
        )}
      </main>

      <aside className="flex flex-col gap-5">
        <div className={cn(SURFACE, "p-5")}>
          <span className="block text-[46px] font-extrabold leading-none tracking-[-0.04em] text-[var(--k-petrol)]">
            {data ? formatMinutes(data.avg_first_response_minutes) : "…"}
          </span>
          <span className="mt-2 block leading-normal text-[var(--k-muted)]">
            Rata-rata kami membalas tiket Anda pertama kali, 30 hari terakhir.
          </span>
        </div>
        {data && data.articles.length > 0 && (
          <div className={cn(SURFACE, "p-5")}>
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
