"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import TicketTrack from "@/components/portal/TicketTrack";
import TopTopicsCard from "@/components/ai-topics/TopTopicsCard";
import { slaLabel } from "@/lib/sla-label";
import { activityNote, formatMinutes, getStaffHome, greetingFor, type StaffHome as Home } from "@/lib/portal-home";

const TONE: Record<string, string> = {
  late: "text-[var(--k-signal)]",
  soon: "text-[#8a5a10]",
  muted: "text-[var(--k-muted)] font-medium",
  work: "text-[var(--k-petrol)]",
};

/** 240 → "4 jam", 90 → "1j 30m". */
function targetText(m: number): string {
  return m % 60 === 0 ? `${m / 60} jam` : formatMinutes(m);
}

/**
 * Beranda staf gaya "Lacak tiket" (SPEC 2026-12-18 §6.3): sapaan, "Paling mendesak" dengan
 * giliran SLA, angka ringkas, dan kartu Topik masalah.
 */
export default function StaffHome({ now }: { now?: Date }) {
  const [data, setData] = useState<Home | null>(null);
  const [error, setError] = useState("");
  const today = now ?? new Date();

  useEffect(() => {
    getStaffHome()
      .then(setData)
      .catch((e) => setError(e?.message ?? "Gagal memuat beranda"));
  }, []);

  const summary = !data
    ? ""
    : data.waiting_count === 0
      ? "Tidak ada tiket yang menunggu balasan tim."
      : `${data.waiting_count} tiket menunggu balasan tim.` +
        (data.late_count > 0 ? ` ${data.late_count} sudah lewat SLA, mulai dari sana.` : "");

  return (
    <div className="grid gap-9 lg:grid-cols-[minmax(0,1fr)_260px]">
      <main className="min-w-0">
        <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-[-0.035em] text-[var(--k-ink)]">
          {greetingFor(today)}, {data?.first_name ?? "Anda"}.
        </h1>
        <p className="mt-2 max-w-[640px] text-base leading-normal text-[var(--k-muted)]">{summary}</p>

        <div className="mt-8 flex items-baseline justify-between border-b-2 border-[var(--k-ink)] pb-2.5">
          <h2 className="text-[22px] font-bold tracking-[-0.02em]">Paling mendesak</h2>
          <Link href="/portal/tickets" className="font-semibold text-[var(--k-petrol)] hover:underline">
            Buka semua tiket
          </Link>
        </div>

        {error && <p className="mt-4 text-sm text-[var(--k-signal)]">{error}</p>}
        {data && data.urgent.length === 0 && <p className="py-8 text-[var(--k-muted)]">Tidak ada tiket yang menunggu tim Anda.</p>}
        {data?.urgent.map((t) => {
          const label = slaLabel(t.sla);
          return (
            <Link
              key={t.id}
              href={`/portal/tickets/${t.id}`}
              className="grid items-center gap-5 border-b border-[var(--k-line)] py-[18px] hover:bg-white/60 md:grid-cols-[minmax(0,1fr)_270px_110px]"
            >
              <div className="flex min-w-0 flex-col gap-1">
                <span className="text-base font-bold">{t.subject}</span>
                <span className="text-[13.5px] text-[var(--k-muted)]">
                  {t.organization ? `${t.organization} · ` : ""}
                  {t.ticket_number ?? `#${t.id}`}. {activityNote(t, today)}.
                </span>
              </div>
              <TicketTrack stage={t.stage} tone={label.tone === "late" ? "late" : "petrol"} />
              <span className={`text-center text-[13.5px] font-bold ${TONE[label.tone]}`}>{label.text}</span>
            </Link>
          );
        })}
      </main>

      <aside className="flex flex-col gap-7 pt-1.5">
        <div className="grid grid-cols-2 gap-[18px]">
          <div>
            <span className="block text-[38px] font-extrabold leading-none tracking-[-0.04em]">{data ? data.open_count : "…"}</span>
            <span className="text-[var(--k-muted)]">tiket terbuka</span>
          </div>
          <div>
            <span className="block text-[38px] font-extrabold leading-none tracking-[-0.04em]">{data ? data.closed_this_week : "…"}</span>
            <span className="text-[var(--k-muted)]">selesai minggu ini</span>
          </div>
          <div className="col-span-2">
            <span className="block text-[38px] font-extrabold leading-none tracking-[-0.04em] text-[var(--k-petrol)]">
              {data ? formatMinutes(data.avg_first_response_minutes) : "…"}
            </span>
            <span className="text-[var(--k-muted)]">
              balasan pertama rata-rata{data ? `, target ${targetText(data.target_minutes)}` : ""}
            </span>
          </div>
        </div>
        <div className="border-t border-[var(--k-line)] pt-5">
          <TopTopicsCard href="/portal/ai-topics" />
        </div>
      </aside>
    </div>
  );
}
