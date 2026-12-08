"use client";

import React, { useState } from "react";
import { updateUser, type AdminUser } from "@/lib/users";

/** Penanda Role CEO (fitur 15) untuk akun Viriya Staff, di panel detail user. */
export default function CeoToggle({
  user,
  onSaved,
}: {
  user: { id: number; is_ceo?: boolean | null };
  onSaved: (saved: AdminUser) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const checked = !!user.is_ceo;

  async function change(next: boolean) {
    setSaving(true);
    setError("");
    try {
      onSaved((await updateUser(user.id, { is_ceo: next })) as AdminUser);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-1">
      <label className="flex items-start gap-2 rounded-lg border border-slate-200 p-3 text-sm">
        <input type="checkbox" className="mt-0.5" checked={checked} disabled={saving} onChange={(e) => change(e.target.checked)} />
        <span>
          <span className="font-semibold text-slate-900">CEO</span> — lihat dan balas semua tiket dari semua organisasi
          <span className="block text-xs text-slate-500">Customer tetap melihat label VIRIYA. Tidak dipilih jadi PIC otomatis.</span>
        </span>
      </label>
      {error && <p className="text-xs text-rose-600">{error}</p>}
    </div>
  );
}
