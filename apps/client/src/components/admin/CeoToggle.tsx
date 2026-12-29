"use client";

import React, { useState } from "react";
import { updateUser, type AdminUser } from "@/lib/users";

type CeoUser = {
  id: number;
  name?: string | null;
  is_ceo?: boolean | null;
  /** Revisi B9a: Admin yang terakhir mengubah role CEO + waktunya. */
  ceo_changer?: { id: number; name: string } | null;
  ceo_changed_at?: string | null;
};

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" });
}

/**
 * Penanda Role CEO (fitur 15) untuk akun Viriya Staff, di panel detail user.
 * Revisi B9a: perubahan dikonfirmasi dulu (kotak di halaman, bukan dialog browser)
 * dan tercatat siapa/kapan.
 */
export default function CeoToggle({ user, onSaved }: { user: CeoUser; onSaved: (saved: AdminUser) => void }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<boolean | null>(null);
  const checked = !!user.is_ceo;
  const who = user.name || "akun ini";

  async function save(next: boolean) {
    setSaving(true);
    setError("");
    try {
      onSaved((await updateUser(user.id, { is_ceo: next })) as AdminUser);
      setPending(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan.");
      setPending(null);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-1">
      <label className="flex items-start gap-2 rounded-lg border border-slate-200 p-3 text-sm">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={checked}
          disabled={saving || pending !== null}
          onChange={(e) => {
            setError("");
            setPending(e.target.checked);
          }}
        />
        <span>
          <span className="font-semibold text-slate-900">CEO</span> — lihat dan balas semua tiket dari semua organisasi
          <span className="block text-xs text-slate-500">Customer tetap melihat label VIRIYA. Tidak dipilih jadi PIC otomatis.</span>
        </span>
      </label>

      {user.ceo_changer && user.ceo_changed_at && (
        <p className="rounded-md bg-slate-50 px-2 py-1 text-xs text-slate-500">
          {checked ? "Diaktifkan" : "Dicabut"} oleh <b>{user.ceo_changer.name}</b> · {fmtDate(user.ceo_changed_at)}
        </p>
      )}

      {pending !== null && (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-3 text-sm shadow-sm">
          <p className="font-semibold text-slate-900">{pending ? `Jadikan ${who} sebagai CEO?` : `Cabut peran CEO dari ${who}?`}</p>
          <p className="text-xs text-slate-600">
            {pending
              ? "Ia akan bisa melihat dan membalas semua tiket di semua organisasi, menerima email semua tiket, dan tidak lagi dipilih sebagai PIC otomatis. Perubahan ini dicatat."
              : "Ia tidak lagi melihat tiket organisasi di luar divisinya. Perubahan ini dicatat."}
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" disabled={saving} onClick={() => setPending(null)} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100">
              Batal
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => save(pending)}
              className="rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
            >
              {pending ? "Ya, jadikan CEO" : "Ya, cabut"}
            </button>
          </div>
        </div>
      )}
      {error && <p className="text-xs text-rose-600">{error}</p>}
    </div>
  );
}
