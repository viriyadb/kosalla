import React from "react";

/**
 * Pilihan "Masih kami kerjakan" di kotak balasan staf (SLA dua arah, fitur 18).
 * Revisi B4: bila pengirim bukan PIC/Team Lead tiket, server selalu menganggap
 * balasannya "Masih kami kerjakan" → tampilkan penjelasan, bukan centang.
 */
export default function ReplyHoldOption({
  countsAsHold,
  picName,
  checked,
  onChange,
}: {
  countsAsHold: boolean;
  picName?: string | null;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  if (countsAsHold) {
    return (
      <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800">
        Anda bukan PIC atau Team Lead tiket ini, jadi balasan Anda dikirim sebagai <b>&quot;Masih kami kerjakan&quot;</b>. Giliran tetap di Viriya sampai PIC
        {picName ? ` (${picName})` : ""} membalas, jadi customer tidak dianggap terlambat.
      </p>
    );
  }

  return (
    <label className="flex items-start gap-2 text-xs text-slate-600">
      <input type="checkbox" className="mt-0.5" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="font-semibold text-slate-800">Masih kami kerjakan</span> — balasan seperti &quot;kami cek dulu&quot;. Giliran belum pindah ke customer, jadi jam SLA customer belum berjalan.
      </span>
    </label>
  );
}
