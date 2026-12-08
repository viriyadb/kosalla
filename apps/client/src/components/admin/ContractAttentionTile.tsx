"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { FileWarning } from "lucide-react";
import { getContractAttention, type AttentionCounts } from "@/lib/contracts";

/** Angka "Kontrak perlu ditindaklanjuti" di dashboard Admin (fitur 20). Tidak tampil kalau nol. */
export default function ContractAttentionTile() {
  const [counts, setCounts] = useState<AttentionCounts | null>(null);

  useEffect(() => {
    getContractAttention()
      .then((r) => setCounts(r.counts))
      .catch(() => setCounts(null));
  }, []);

  if (!counts || counts.total === 0) return null;

  return (
    // Gaya kartu sama dengan kartu angka dashboard Admin (putih, ikon berwarna).
    <Link
      href="/admin/contracts"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-amber-300 hover:bg-amber-50/40"
    >
      <span className="flex min-w-0 items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
          <FileWarning className="size-5" />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-bold text-slate-900">
            {counts.total} kontrak perlu ditindaklanjuti
          </span>
          <span className="block text-xs text-slate-500">
            Sudah habis {counts.expired} · 30 hari lagi atau kurang {counts.soon} · Masa pengingat {counts.reminder}
          </span>
        </span>
      </span>
      <span className="text-xs font-medium text-teal-600">Buka Contracts →</span>
    </Link>
  );
}
