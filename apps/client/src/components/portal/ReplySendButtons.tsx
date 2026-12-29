import React from "react";
import { Send } from "lucide-react";

/**
 * Tombol kirim di kotak balasan (pengganti centang "Masih kami kerjakan").
 * - choice    : PIC/Team Lead di balasan ke customer — [Kirim kabar sementara] [Kirim jawaban].
 *               Kabar sementara = sla_hold: giliran tetap di Viriya, jam customer belum jalan.
 * - auto-hold : staf lain (revisi B4) — satu tombol; server selalu menganggapnya kabar sementara.
 * - plain     : customer & catatan internal — satu tombol "Kirim".
 * onSend(hold): hold=true hanya dari "Kirim kabar sementara".
 */
export default function ReplySendButtons({
  mode,
  picName,
  disabled,
  busyLabel,
  onSend,
}: {
  mode: "choice" | "auto-hold" | "plain";
  picName?: string | null;
  disabled?: boolean;
  /** Teks tombol saat sedang mengirim / menunggu lampiran. */
  busyLabel?: string | null;
  onSend: (hold: boolean) => void;
}) {
  const primary =
    "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-teal-700 disabled:opacity-60";
  const secondary =
    "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60";

  const send = (label: string) => (
    <button type="button" className={primary} disabled={disabled} onClick={() => onSend(false)}>
      <Send className="size-4" />
      {busyLabel ?? label}
    </button>
  );

  if (mode === "plain") return send("Kirim");

  if (mode === "auto-hold") {
    return (
      <div className="flex flex-col items-end gap-2">
        <p className="max-w-md rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800">
          Anda bukan PIC atau Team Lead tiket ini, jadi balasan Anda dikirim sebagai <b>&quot;Masih kami kerjakan&quot;</b>. Giliran tetap di Viriya sampai PIC
          {picName ? ` (${picName})` : ""} membalas, jadi customer tidak dianggap terlambat.
        </p>
        {send("Kirim balasan")}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={secondary} disabled={disabled} onClick={() => onSend(true)}>
          {busyLabel ?? "Kirim kabar sementara"}
        </button>
        {send("Kirim jawaban")}
      </div>
      <p className="text-xs text-slate-500">Kabar sementara: customer belum perlu membalas.</p>
    </div>
  );
}
