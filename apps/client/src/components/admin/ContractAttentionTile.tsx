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
    <Link
      href="/admin/contracts"
      className="flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900 hover:bg-amber-100"
    >
      <span className="flex items-center gap-3">
        <FileWarning className="size-5 text-amber-600" />
        <span>
          <b className="text-base">{counts.total}</b> kontrak perlu ditindaklanjuti
          <span className="block text-xs text-amber-700">
            Sudah habis {counts.expired} · 30 hari lagi atau kurang {counts.soon} · Masa pengingat {counts.reminder}
          </span>
        </span>
      </span>
      <span className="text-xs font-semibold">Buka Contracts →</span>
    </Link>
  );
}
