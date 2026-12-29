import React from "react";
import { Loader2 } from "lucide-react";

/**
 * Isi kolom "PIC" di form buat tiket. PIC dipilih server setelah tiket dikirim.
 * Teks tidak dipotong (revisi T9); nama divisi hanya untuk superadmin, customer
 * tidak melihatnya (revisi B13).
 */
export default function PicField({
  hasProduct,
  loading,
  teamName,
  showTeam,
}: {
  hasProduct: boolean;
  loading: boolean;
  teamName: string;
  showTeam: boolean;
}) {
  const box = "flex min-h-10 flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm";

  if (!hasProduct) return <div className={`${box} text-slate-400`}>Pilih produk dulu</div>;
  if (loading) {
    return (
      <div className={`${box} text-slate-400`}>
        <Loader2 className="size-4 animate-spin" /> Menentukan penanganan…
      </div>
    );
  }
  if (!teamName) return <div className={`${box} text-slate-500`}>Tim Viriya akan memilih penanganan tiket ini.</div>;

  return (
    <div className={box}>
      {showTeam && <span className="shrink-0 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-600">{teamName}</span>}
      <span className="text-slate-600">Dipilih otomatis setelah tiket dikirim.</span>
    </div>
  );
}
