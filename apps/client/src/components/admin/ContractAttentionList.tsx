"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { FOLLOWUP_OPTIONS, getContractAttention, saveContractFollowup, type AttentionCounts, type AttentionRow, type FollowupStatus } from "@/lib/contracts";
import { cn } from "@/lib/utils";

const GROUPS: Array<[AttentionRow["group"], string, string]> = [
  ["expired", "Sudah habis", "border-rose-200 bg-rose-50 text-rose-700"],
  ["soon", "30 hari lagi atau kurang", "border-amber-200 bg-amber-50 text-amber-700"],
  ["reminder", "Masuk masa pengingat", "border-sky-200 bg-sky-50 text-sky-700"],
];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

/** "2026-11-28" → "28 Nov 2026". */
function dateLabel(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return y && m && d ? `${d} ${MONTHS[m - 1]} ${y}` : iso;
}

function daysText(d: number): string {
  if (d < 0) return `Habis ${-d} hari lalu`;
  if (d === 0) return "Habis hari ini";
  return `${d} hari lagi`;
}

function FollowupForm({ row, onSaved }: { row: AttentionRow; onSaved: () => void }) {
  const [status, setStatus] = useState<FollowupStatus>(row.followup_status ?? "contacted");
  const [note, setNote] = useState(row.followup_note ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setSaving(true);
    setError("");
    try {
      await saveContractFollowup(row.contract_id, status, note);
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-2 space-y-2 rounded-lg bg-slate-50 p-2">
      <div className="flex flex-wrap gap-2">
        <select aria-label="Tindak lanjut" className="rounded-md border border-slate-200 px-2 py-1 text-xs" value={status} onChange={(e) => setStatus(e.target.value as FollowupStatus)}>
          {FOLLOWUP_OPTIONS.map(([k, l]) => (
            <option key={k} value={k}>{l}</option>
          ))}
        </select>
        <input
          aria-label="Catatan"
          className="min-w-[12rem] flex-1 rounded-md border border-slate-200 px-2 py-1 text-xs"
          placeholder={status === "other" ? "Wajib diisi" : "Opsional"}
          value={note}
          maxLength={1000}
          onChange={(e) => setNote(e.target.value)}
        />
        <button type="button" disabled={saving} onClick={save} className="rounded-md bg-teal-600 px-3 py-1 text-xs font-semibold text-white disabled:opacity-60">
          Simpan
        </button>
      </div>
      {error && <p className="text-xs text-rose-600">{error}</p>}
    </div>
  );
}

/**
 * "Kontrak perlu ditindaklanjuti" (fitur 20): per organisasi, kelompok habis /
 * 30 hari / masa pengingat, catatan tindak lanjut, dan tombol Perpanjang.
 */
export default function ContractAttentionList({
  onRenew,
  renewDisabled = false,
}: {
  onRenew: (row: AttentionRow) => void;
  /** Perpanjang belum bisa dipakai, mis. daftar organisasi untuk formulirnya belum dimuat. */
  renewDisabled?: boolean;
}) {
  const [rows, setRows] = useState<AttentionRow[] | null>(null);
  const [counts, setCounts] = useState<AttentionCounts | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    getContractAttention()
      .then((r) => {
        setRows(r.rows);
        setCounts(r.counts);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Gagal memuat pengingat kontrak."));
  }, []);

  useEffect(load, [load]);

  if (error) return <p className="text-sm text-rose-600">{error}</p>;
  if (!rows || !counts) return <Loader2 className="size-4 animate-spin text-slate-400" />;
  if (rows.length === 0) return <p className="text-sm text-slate-500">Tidak ada kontrak yang perlu ditindaklanjuti.</p>;

  return (
    <div className="space-y-4">
      {GROUPS.map(([g, label, cls]) => {
        const list = rows.filter((r) => r.group === g);
        if (list.length === 0) return null;
        return (
          <div key={g} className="space-y-2">
            <h3 className={cn("inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold", cls)}>
              {label} ({counts[g]})
            </h3>
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {list.map((r) => (
                <li key={r.contract_id} className="px-3 py-2.5 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900">{r.organization.name}</p>
                      <p className="text-xs text-slate-500">
                        {r.contract_number} · berakhir {dateLabel(r.end_date)} · <span className="font-medium text-slate-700">{daysText(r.days_left)}</span>
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {r.followup_label
                          ? `${r.followup_label}${r.followup_note ? ` · ${r.followup_note}` : ""}${r.followup_by ? ` (${r.followup_by})` : ""}`
                          : "Belum ada tindak lanjut"}
                      </p>
                    </div>
                    <div className="flex gap-1.5">
                      <button type="button" onClick={() => setEditing(editing === r.contract_id ? null : r.contract_id)} className="rounded-md border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                        Catat tindak lanjut
                      </button>
                      <button type="button" onClick={() => onRenew(r)} disabled={renewDisabled} className="rounded-md bg-teal-600 px-2 py-1 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-60">
                        Perpanjang
                      </button>
                    </div>
                  </div>
                  {editing === r.contract_id && (
                    <FollowupForm
                      row={r}
                      onSaved={() => {
                        setEditing(null);
                        load();
                      }}
                    />
                  )}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
