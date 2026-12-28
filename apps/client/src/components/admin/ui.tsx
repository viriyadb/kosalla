"use client";

import React from "react";
import { cn } from "@/lib/utils";

/* Warna var(--k-*) di berkas ini membawa warna cadangan: tombol dan isian juga dipakai di dialog,
   yang dirender ke <body> di luar .portal-theme. */

/* Input / select base style */
export const adminInput =
  "h-11 w-full rounded-[10px] border border-[var(--k-line,#dbe3e3)] bg-white px-3 text-sm text-[var(--k-ink,#17262a)] " +
  "placeholder:text-[var(--k-muted,#5a6b6e)] transition focus:border-[var(--k-petrol,#0e4a4f)] focus:outline-none focus:ring-2 focus:ring-[var(--k-petrol,#0e4a4f)]/30 disabled:opacity-60";

/* Tombol utama */
export const adminPrimaryBtn =
  "inline-flex items-center justify-center gap-1.5 min-h-11 rounded-[10px] bg-[var(--k-petrol,#0e4a4f)] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0b3d41] disabled:opacity-60 disabled:cursor-not-allowed";

/* Tombol sekunder (garis) */
export const adminGhostBtn =
  "inline-flex items-center justify-center gap-1.5 min-h-11 rounded-[10px] border border-[var(--k-petrol,#0e4a4f)] bg-white px-3 py-1.5 text-sm font-semibold text-[var(--k-petrol,#0e4a4f)] transition-colors hover:bg-[var(--k-petrol-2,#e3eeee)] disabled:opacity-60";

type Tone = "teal" | "amber" | "sky" | "emerald" | "rose" | "slate" | "blue";

const TONES: Record<Tone, string> = {
  teal: "bg-[var(--k-petrol-2,#e3eeee)] text-[var(--k-petrol,#0e4a4f)]",
  amber: "bg-amber-50 text-amber-600",
  sky: "bg-sky-50 text-sky-600",
  emerald: "bg-emerald-50 text-emerald-600",
  rose: "bg-rose-50 text-rose-600",
  slate: "bg-slate-100 text-slate-600",
  blue: "bg-blue-50 text-blue-600",
};

export function PageHead({
  title,
  subtitle,
  action,
}: {
  /** Tidak digambar lagi; tetap diterima supaya halaman lama tidak perlu diubah. */
  icon?: React.ReactNode;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-[-0.035em] text-[var(--k-ink,#17262a)]">{title}</h1>
        {subtitle && <p className="mt-2 max-w-[620px] text-base text-[var(--k-muted,#5a6b6e)]">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function StatCard({
  icon,
  tone = "teal",
  value,
  label,
}: {
  icon: React.ReactNode;
  tone?: Tone;
  value: React.ReactNode;
  label: string;
}) {
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-[var(--k-line,#dbe3e3)] bg-white p-4">
      <div className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl", TONES[tone])}>
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-2xl font-extrabold leading-tight text-[var(--k-ink,#17262a)]">{value}</p>
        <p className="text-sm leading-snug text-[var(--k-muted,#5a6b6e)]">{label}</p>
      </div>
    </div>
  );
}

export function SectionCard({
  icon,
  iconTone = "teal",
  title,
  subtitle,
  action,
  children,
}: {
  icon?: React.ReactNode;
  iconTone?: Tone;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--k-line,#dbe3e3)] bg-white">
      <div className="flex items-center gap-3 border-b border-[var(--k-line,#dbe3e3)] px-5 py-4">
        {icon && (
          <div className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", TONES[iconTone])}>
            {icon}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-bold text-[var(--k-ink,#17262a)]">{title}</h3>
          {subtitle && <p className="mt-0.5 text-sm text-[var(--k-muted,#5a6b6e)]">{subtitle}</p>}
        </div>
        {action}
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

export function Field({
  label,
  required,
  error,
  htmlFor,
  children,
}: {
  label: string;
  required?: boolean;
  /** Pesan error kolom ini (mis. dari 422 server), tampil tepat di bawah isian. */
  error?: string;
  /** id isian di dalamnya, supaya label terbaca pembaca layar dan bisa diklik. */
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-semibold text-[var(--k-ink,#17262a)]">
        {label}
        {required && <span className="text-red-500"> *</span>}
      </label>
      {children}
      {error ? (
        <p data-field-error className="mt-1 text-xs text-rose-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/* Keterangan di bawah daftar yang berhenti di batas aman (lihat lib/fetch-all-pages). */
export function TruncatedNote({ shown }: { shown: number }) {
  return <p className="mt-3 text-sm text-[var(--k-muted)]">{`Menampilkan ${shown.toLocaleString("id-ID")} pertama.`}</p>;
}

/* Small round icon avatar for list rows */
export function RowIcon({ icon, tone = "teal" }: { icon: React.ReactNode; tone?: Tone }) {
  return (
    <div className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", TONES[tone])}>
      {icon}
    </div>
  );
}
