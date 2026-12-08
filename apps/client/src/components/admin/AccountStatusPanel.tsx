"use client";

import React, { useState } from "react";
import { activateUser, deactivateUser, type AdminUser } from "@/lib/users";

type StatusUser = {
  id: number;
  is_active?: boolean | null;
  deactivated_at?: string | null;
  deactivation_reason?: string | null;
};

function fmtDate(iso?: string | null): string {
  if (!iso) return "–";
  return new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}

/** Status akun di panel detail Admin Users (fitur 17): nonaktifkan dengan alasan, atau aktifkan lagi. */
export default function AccountStatusPanel({ user, onSaved }: { user: StatusUser; onSaved: (saved: AdminUser) => void }) {
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const active = user.is_active !== false;

  async function run(fn: () => Promise<unknown>) {
    setSaving(true);
    setError("");
    try {
      onSaved((await fn()) as AdminUser);
      setAsking(false);
      setReason("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan.");
    } finally {
      setSaving(false);
    }
  }

  if (!active) {
    return (
      <div className="space-y-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
        <p>
          <span className="font-semibold">Nonaktif</span> sejak {fmtDate(user.deactivated_at)}
          {user.deactivation_reason ? ` · ${user.deactivation_reason}` : ""}
        </p>
        <p className="text-xs text-rose-700">Tidak bisa masuk dan tidak menerima email. Riwayat tiketnya tetap utuh.</p>
        <button type="button" disabled={saving} onClick={() => run(() => activateUser(user.id))} className="rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60">
          Aktifkan lagi
        </button>
        {error && <p className="text-xs text-rose-700">{error}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-2 rounded-lg border border-slate-200 p-3 text-sm">
      <p className="text-slate-700">
        <span className="font-semibold text-emerald-700">Aktif</span>. Untuk orang yang sudah keluar, nonaktifkan saja: akun tidak bisa masuk, riwayat tiket tetap utuh.
      </p>
      {!asking ? (
        <button type="button" onClick={() => setAsking(true)} className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50">
          Nonaktifkan akun
        </button>
      ) : (
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-600" htmlFor={`reason-${user.id}`}>
            Alasan
          </label>
          <textarea
            id={`reason-${user.id}`}
            value={reason}
            maxLength={500}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Misalnya: sudah keluar per 30 Nov"
            className="w-full rounded-md border border-slate-200 px-2 py-1.5 text-sm outline-none focus:border-rose-300"
            rows={2}
          />
          <p className="text-xs text-slate-500">Akun langsung keluar dari semua perangkat. Staf yang masih memegang tiket aktif harus dialihkan dulu.</p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={saving || reason.trim() === ""}
              onClick={() => run(() => deactivateUser(user.id, reason.trim()))}
              className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              Nonaktifkan
            </button>
            <button type="button" onClick={() => { setAsking(false); setError(""); }} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100">
              Batal
            </button>
          </div>
        </div>
      )}
      {error && <p className="text-xs text-rose-700">{error}</p>}
    </div>
  );
}
