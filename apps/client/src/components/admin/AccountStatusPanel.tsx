"use client";

import React, { useState } from "react";
import { activateUser, deactivateUser, getOpenTickets, type AdminUser, type OpenTickets, type ReporterAction } from "@/lib/users";

type StatusUser = {
  id: number;
  is_active?: boolean | null;
  deactivated_at?: string | null;
  deactivation_reason?: string | null;
  master_role_id?: number | null;
};

function fmtDate(iso?: string | null): string {
  if (!iso) return "–";
  return new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}

/**
 * Status akun di panel detail Admin Users (fitur 17): nonaktifkan dengan alasan, atau aktifkan lagi.
 * Revisi B7: customer yang masih punya tiket terbuka → pindahkan pelapor ke rekan satu organisasi
 * atau tutup tiketnya.
 */
export default function AccountStatusPanel({ user, onSaved }: { user: StatusUser; onSaved: (saved: AdminUser) => void }) {
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<OpenTickets | null>(null);
  const [choice, setChoice] = useState<"move" | "close">("move");
  const [reporterId, setReporterId] = useState<number | "">("");
  const active = user.is_active !== false;
  const isCustomer = user.master_role_id === 3;
  const hasOpen = !!open && open.count > 0;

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

  function ask() {
    setAsking(true);
    if (isCustomer) {
      getOpenTickets(user.id)
        .then((o) => {
          setOpen(o);
          // Tanpa rekan aktif, memindahkan pelapor tidak mungkin → langsung "Tutup".
          if (o.colleagues.length === 0) setChoice("close");
        })
        .catch(() => setOpen(null));
    }
  }

  function deactivate() {
    if (!hasOpen) return run(() => deactivateUser(user.id, reason.trim()));
    const action: ReporterAction = choice === "move" ? { ticket_action: "move", new_reporter_id: Number(reporterId) } : { ticket_action: "close" };
    return run(() => deactivateUser(user.id, reason.trim(), action));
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

  const confirmLabel = !hasOpen ? "Nonaktifkan" : choice === "move" ? "Pindahkan & nonaktifkan" : "Tutup & nonaktifkan";
  const confirmDisabled = saving || reason.trim() === "" || (hasOpen && choice === "move" && reporterId === "");

  return (
    <div className="space-y-2 rounded-lg border border-slate-200 p-3 text-sm">
      <p className="text-slate-700">
        <span className="font-semibold text-emerald-700">Aktif</span>. Untuk orang yang sudah keluar, nonaktifkan saja: akun tidak bisa masuk, riwayat tiket tetap utuh.
      </p>
      {!asking ? (
        <button type="button" onClick={ask} className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50">
          Nonaktifkan akun
        </button>
      ) : (
        <div className="space-y-2">
          {hasOpen && open && (
            <div className="space-y-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-rose-800">
              <p className="font-semibold">Akun ini masih punya {open.count} tiket terbuka</p>
              <p className="text-xs">
                Kalau dinonaktifkan tanpa tindakan, balasan Viriya tidak sampai ke siapa pun dan SLA customer terus berjalan. Pilih yang dilakukan dengan tiketnya:
              </p>
              <label className="flex items-center gap-2 text-xs font-semibold">
                <input
                  type="radio"
                  name={`ticket-action-${user.id}`}
                  checked={choice === "move"}
                  disabled={open.colleagues.length === 0}
                  onChange={() => setChoice("move")}
                />
                Pindahkan pelapor ke rekan satu organisasi
              </label>
              {open.colleagues.length === 0 && (
                <p className="text-xs">Tidak ada rekan aktif di organisasi ini, jadi tiketnya hanya bisa ditutup.</p>
              )}
              {choice === "move" && (
                <select
                  aria-label="Rekan pengganti"
                  value={reporterId}
                  onChange={(e) => setReporterId(e.target.value ? Number(e.target.value) : "")}
                  className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-800"
                >
                  <option value="">{open.colleagues.length > 0 ? "Pilih rekan…" : "Tidak ada rekan aktif di organisasi ini"}</option>
                  {open.colleagues.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.email ? ` · ${c.email}` : ""}
                    </option>
                  ))}
                </select>
              )}
              <label className="flex items-center gap-2 text-xs font-semibold">
                <input type="radio" name={`ticket-action-${user.id}`} checked={choice === "close"} onChange={() => setChoice("close")} />
                Tutup semua tiketnya dengan catatan
              </label>
            </div>
          )}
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
              disabled={confirmDisabled}
              onClick={deactivate}
              className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {confirmLabel}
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
