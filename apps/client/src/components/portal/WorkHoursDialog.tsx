"use client";

import React, { useState } from "react";
import { Loader2, XCircle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { todayJakarta } from "@/lib/availability";
import { fieldErrors } from "@/lib/http-error";
import { durationLabel } from "@/lib/sla";
import { cn } from "@/lib/utils";
import { MAX_MINUTES, QUICK_MINUTES, clearWorkHours, saveWorkHours, type TicketWork } from "@/lib/work-hours";

const inputCls =
  "rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30 disabled:opacity-60";
const labelCls = "mb-1.5 block text-sm font-semibold text-slate-700";
const plainBtnCls = "rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-60";

/** Isian kosong = 0; selain bilangan bulat = null. */
function wholeNumber(text: string): number | null {
  const t = text.trim();
  if (t === "") return 0;
  return /^\d+$/.test(t) ? Number(t) : null;
}

function errorText(e: unknown, fallback: string): string {
  return Object.values(fieldErrors(e))[0] ?? (e instanceof Error && e.message ? e.message : fallback);
}

type Props = {
  open: boolean;
  ticketId: number | string;
  initial: TicketWork | null;
  /** Target Viriya dalam menit; null = tanpa baris pembanding. */
  targetMinutes: number | null;
  onClose: () => void;
  onSaved: () => void;
};

/** Dialog isi / ubah / hapus jam pengerjaan, hanya untuk tiket yang masih terbuka. */
export default function WorkHoursDialog({ open, onClose, ...form }: Props) {
  const [busy, setBusy] = useState(false);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Jam pengerjaan</DialogTitle>
          <DialogDescription>
            Berapa lama engineer mengerjakan masalah ini. Hanya terlihat oleh staf Viriya.
          </DialogDescription>
        </DialogHeader>
        {/* Dipasang ulang tiap dialog dibuka, jadi isian selalu mulai dari data terakhir. */}
        <WorkHoursForm {...form} busy={busy} setBusy={setBusy} onClose={onClose} />
      </DialogContent>
    </Dialog>
  );
}

function WorkHoursForm({
  ticketId,
  initial,
  targetMinutes,
  busy,
  setBusy,
  onClose,
  onSaved,
}: Omit<Props, "open"> & { busy: boolean; setBusy: (busy: boolean) => void }) {
  const [hours, setHours] = useState(initial ? String(Math.floor(initial.minutes / 60)) : "");
  const [mins, setMins] = useState(initial ? String(initial.minutes % 60) : "");
  const [date, setDate] = useState(initial?.date ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");

  const h = wholeNumber(hours);
  const m = wholeNumber(mins);
  const total = h === null || m === null ? null : h * 60 + m;
  const tooLong = total !== null && total > MAX_MINUTES;
  const valid = total !== null && total >= 1 && !tooLong;
  const hint = total === null ? "Isi jam dan menit dengan angka bulat." : tooLong ? `Paling banyak ${durationLabel(MAX_MINUTES)}.` : "";
  const late = valid && targetMinutes !== null && total > targetMinutes;

  function pick(minutes: number) {
    setHours(String(Math.floor(minutes / 60)));
    setMins(String(minutes % 60));
  }

  async function run(action: () => Promise<unknown>, fallback: string) {
    setBusy(true);
    setError("");
    try {
      await action();
      onSaved();
    } catch (e: unknown) {
      setError(errorText(e, fallback));
    } finally {
      setBusy(false);
    }
  }

  function save() {
    if (!valid || busy) return;
    run(
      () => saveWorkHours(ticketId, { minutes: total, work_date: date || null, note: note.trim() || null }),
      "Gagal menyimpan jam pengerjaan.",
    );
  }

  return (
    <div className="space-y-4">
      <div role="group" aria-labelledby="work-length">
        <span id="work-length" className={labelCls}>
          Lama pengerjaan
        </span>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_MINUTES.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => pick(q)}
              disabled={busy}
              aria-pressed={total === q}
              className={cn(
                "rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-60",
                total === q ? "border-teal-600 bg-teal-600 text-white" : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50",
              )}
            >
              {durationLabel(q)}
            </button>
          ))}
        </div>
        <div className="mt-2 flex items-center gap-2 text-sm text-slate-500">
          <input
            id="work-hours"
            inputMode="numeric"
            autoComplete="off"
            placeholder="0"
            className={cn(inputCls, "h-10 w-20 text-right tabular-nums")}
            value={hours}
            onChange={(e) => setHours(e.target.value)}
            disabled={busy}
            aria-describedby={hint ? "work-hint" : undefined}
          />
          <label htmlFor="work-hours">Jam</label>
          <input
            id="work-minutes"
            inputMode="numeric"
            autoComplete="off"
            placeholder="0"
            className={cn(inputCls, "ml-2 h-10 w-20 text-right tabular-nums")}
            value={mins}
            onChange={(e) => setMins(e.target.value)}
            disabled={busy}
            aria-describedby={hint ? "work-hint" : undefined}
          />
          <label htmlFor="work-minutes">Menit</label>
        </div>
        {hint && (
          <p id="work-hint" className="mt-1 text-xs text-amber-700">
            {hint}
          </p>
        )}
      </div>

      <div>
        <label htmlFor="work-date" className={labelCls}>
          Tanggal dikerjakan <span className="font-normal text-slate-500">(tidak wajib)</span>
        </label>
        <input
          id="work-date"
          type="date"
          max={todayJakarta()}
          className={cn(inputCls, "h-10 w-full")}
          value={date}
          onChange={(e) => setDate(e.target.value)}
          disabled={busy}
        />
      </div>

      <div>
        <label htmlFor="work-note" className={labelCls}>
          Catatan <span className="font-normal text-slate-500">(tidak wajib)</span>
        </label>
        <textarea
          id="work-note"
          className={cn(inputCls, "min-h-[80px] w-full py-2")}
          value={note}
          maxLength={500}
          onChange={(e) => setNote(e.target.value)}
          disabled={busy}
        />
      </div>

      {valid && targetMinutes !== null && (
        <div className="rounded-xl border border-slate-200 p-3 text-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-slate-700">{`${durationLabel(total)} dari target ${durationLabel(targetMinutes)}`}</span>
            <span className={cn("text-xs font-semibold", late ? "text-rose-700" : "text-emerald-700")}>
              {late ? "Lewat target" : "Tepat waktu"}
            </span>
          </div>
          <div aria-hidden className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
            <div
              className={cn("h-full rounded-full", late ? "bg-rose-700" : "bg-emerald-700")}
              style={{ width: `${late ? 100 : Math.round((total / targetMinutes) * 100)}%` }}
            />
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <XCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{error}</span>
        </div>
      )}

      {confirming ? (
        <div role="group" aria-labelledby="work-confirm" className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <p id="work-confirm" className="text-sm font-semibold text-slate-700">
            Hapus jam pengerjaan tiket ini?
          </p>
          <div className="ml-auto flex gap-2">
            <button type="button" autoFocus onClick={() => setConfirming(false)} disabled={busy} className={plainBtnCls}>
              Tidak jadi
            </button>
            <button
              type="button"
              onClick={() => run(() => clearWorkHours(ticketId), "Gagal menghapus jam pengerjaan.")}
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-5 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
            >
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
              Ya, hapus
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {initial && (
            <button
              type="button"
              onClick={() => {
                setError("");
                setConfirming(true);
              }}
              disabled={busy}
              className="text-sm font-semibold text-red-700 hover:underline disabled:opacity-60"
            >
              Hapus jam pengerjaan
            </button>
          )}
          <div className="ml-auto flex gap-2">
            <button type="button" onClick={onClose} disabled={busy} className={plainBtnCls}>
              Batal
            </button>
            <button
              type="button"
              onClick={save}
              disabled={busy || !valid}
              className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
            >
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
              Simpan jam pengerjaan
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
