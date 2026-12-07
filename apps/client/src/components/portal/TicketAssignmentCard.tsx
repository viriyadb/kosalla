"use client";

import React, { useState } from "react";
import { Loader2, UserCheck, XCircle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  PIC_CHANGE_REASONS,
  assignmentStateLabel,
  changeTicketPic,
  getPicCandidates,
  validatePicChange,
  type PicCandidate,
  type TicketAssignment,
} from "@/lib/ticket-assignment";
import { cn } from "@/lib/utils";

const STATE_CLS: Record<TicketAssignment["state"], string> = {
  auto: "bg-teal-50 text-teal-700 border-teal-200",
  manual: "bg-amber-50 text-amber-700 border-amber-200",
  waiting: "bg-amber-50 text-amber-700 border-amber-200",
  pm: "bg-sky-50 text-sky-700 border-sky-200",
  none: "bg-slate-50 text-slate-500 border-slate-200",
};

function fmtDate(iso: string | null) {
  if (!iso) return "Belum pernah";
  try {
    return new Date(iso).toLocaleString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function initials(name?: string | null) {
  return (
    String(name ?? "")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30";

/**
 * Kartu Penugasan di detail tiket (staf Viriya saja): PIC, cara dipilih,
 * alasan, tabel kandidat, dan tombol Ganti PIC untuk Team Lead divisi.
 */
export default function TicketAssignmentCard({
  ticketId,
  assignment,
  canChangePic,
  onChanged,
}: {
  ticketId: number | string;
  assignment: TicketAssignment;
  canChangePic: boolean;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [options, setOptions] = useState<PicCandidate[]>([]);
  const [userId, setUserId] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const cands = assignment.candidates ?? [];
  // Belum ada PIC (mis. tiket tanpa divisi) → "Pilih PIC", selain itu "Ganti PIC".
  const actionLabel = assignment.pic ? "Ganti PIC" : "Pilih PIC";

  async function openDialog() {
    setOpen(true);
    setUserId(null);
    setReason("");
    setNote("");
    setError("");
    setLoading(true);
    try {
      const rows = await getPicCandidates(ticketId);
      setOptions(rows.filter((r) => !r.is_current));
    } catch (e: unknown) {
      setOptions([]);
      setError(e instanceof Error ? e.message : "Gagal memuat anggota divisi.");
    } finally {
      setLoading(false);
    }
  }

  async function save() {
    const msg = validatePicChange({ user_id: userId, reason, note });
    if (msg) {
      setError(msg);
      return;
    }
    setSaving(true);
    setError("");
    try {
      await changeTicketPic(ticketId, { user_id: userId as number, reason, note });
      setOpen(false);
      onChanged();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Gagal mengganti PIC.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-teal-100 text-teal-600">
          <UserCheck className="size-4" />
        </div>
        <h3 className="text-xs font-bold uppercase tracking-widest text-slate-600">Penugasan</h3>
        <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-semibold", STATE_CLS[assignment.state])}>
          {assignmentStateLabel(assignment.state)}
        </span>
      </div>

      <div className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-full bg-teal-600 text-sm font-bold text-white">
              {assignment.pic ? initials(assignment.pic.name) : "?"}
            </span>
            <div>
              <p className="text-sm font-bold text-slate-900">{assignment.pic?.name ?? "Belum ada PIC"}</p>
              <p className="text-xs text-slate-500">
                {assignment.team ? `PIC · ${assignment.team.name}` : "Tiket belum masuk divisi"}
              </p>
            </div>
          </div>
          {canChangePic && (
            <button
              type="button"
              onClick={openDialog}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
            >
              {actionLabel}
            </button>
          )}
        </div>

        {(assignment.reason || assignment.by) && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
            {assignment.by && <p className="text-xs font-semibold text-slate-500">Diganti oleh {assignment.by.name}</p>}
            {assignment.reason && <p>{assignment.reason}</p>}
            {assignment.at && <p className="mt-1 text-xs text-slate-400">{fmtDate(assignment.at)}</p>}
          </div>
        )}

        {cands.length > 0 && (
          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-slate-400">
              Alasan pemilihan PIC
            </p>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Kandidat</th>
                    <th className="px-3 py-2 font-semibold">Status</th>
                    <th className="px-3 py-2 font-semibold">Tiket aktif</th>
                    <th className="px-3 py-2 font-semibold">Terakhir dapat tiket</th>
                    <th className="px-3 py-2 font-semibold">Hasil</th>
                  </tr>
                </thead>
                <tbody>
                  {cands.map((c) => (
                    <tr key={c.user_id} className={cn("border-t border-slate-100", c.result === "Terpilih" && "bg-teal-50/60")}>
                      <td className="px-3 py-2 text-slate-900">{c.is_lead ? `${c.name} (Team Lead)` : c.name}</td>
                      <td className="px-3 py-2">{c.status}</td>
                      <td className="px-3 py-2 tabular-nums">{c.active_count}</td>
                      <td className="px-3 py-2">{fmtDate(c.last_assigned_at)}</td>
                      <td className="px-3 py-2 font-medium">{c.result ?? "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      <Dialog open={open} onOpenChange={(o) => !saving && setOpen(o)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{actionLabel}</DialogTitle>
            <DialogDescription>
              Pilih anggota divisi dan alasannya. Pergantian dan alasannya masuk ke riwayat tiket. PIC lama dan baru dapat email.
            </DialogDescription>
          </DialogHeader>

          {loading ? (
            <div className="flex items-center gap-2 py-6 text-sm text-slate-400">
              <Loader2 className="size-4 animate-spin" /> Memuat anggota divisi…
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <label htmlFor="pic-to" className="mb-1.5 block text-sm font-semibold text-slate-700">
                  PIC baru
                </label>
                <select
                  id="pic-to"
                  className={cn(inputCls, "h-10")}
                  value={userId ?? ""}
                  onChange={(e) => setUserId(e.target.value ? Number(e.target.value) : null)}
                >
                  <option value="">— Pilih anggota —</option>
                  {options.map((o) => (
                    <option key={o.user_id} value={o.user_id}>
                      {`${o.name}${o.is_lead ? " (Team Lead)" : ""} · ${o.active_count} tiket aktif${o.available ? "" : ` · ${o.status}`}`}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="pic-reason" className="mb-1.5 block text-sm font-semibold text-slate-700">
                  Alasan
                </label>
                <select
                  id="pic-reason"
                  className={cn(inputCls, "h-10")}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                >
                  <option value="">— Pilih alasan —</option>
                  {PIC_CHANGE_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="pic-note" className="mb-1.5 block text-sm font-semibold text-slate-700">
                  {reason === "Lainnya" ? "Catatan (wajib)" : "Catatan (opsional)"}
                </label>
                <textarea
                  id="pic-note"
                  className={cn(inputCls, "min-h-[80px] py-2")}
                  value={note}
                  maxLength={1000}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>

              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                  <XCircle className="mt-0.5 size-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  disabled={saving}
                  className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-60"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={save}
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
                >
                  {saving && <Loader2 className="size-4 animate-spin" />}
                  Simpan
                </button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
