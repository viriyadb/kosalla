"use client";

import React, { useState } from "react";
import { AtSign, Loader2, X } from "lucide-react";
import { MAX_MENTIONS, filterCandidates, getMentionCandidates, type MentionUser } from "@/lib/mentions";

/**
 * Baris "Sebut rekan" di atas editor catatan internal (fitur 14). Kotak balasan
 * memakai editor rich text, jadi rekan dipilih sebagai chip, bukan diketik "@".
 */
export default function MentionPicker({
  ticketId,
  selected,
  onChange,
}: {
  ticketId: number | string;
  selected: MentionUser[];
  onChange: (next: MentionUser[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState<MentionUser[] | null>(null);
  const [q, setQ] = useState("");
  const [error, setError] = useState("");

  const full = selected.length >= MAX_MENTIONS;

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next && all === null) {
      setError("");
      getMentionCandidates(ticketId)
        .then(setAll)
        .catch((e) => setError(e instanceof Error ? e.message : "Gagal memuat daftar rekan."));
    }
  }

  function pick(u: MentionUser) {
    onChange([...selected, u]);
    setQ("");
    setOpen(false);
  }

  const options = all ? filterCandidates(all, q, selected) : [];

  return (
    <div className="relative flex flex-wrap items-center gap-2 text-sm">
      <span className="text-xs font-semibold text-amber-800">Sebut rekan:</span>
      {selected.map((u) => (
        <span key={u.id} className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-white px-2 py-0.5 text-xs font-medium text-amber-800">
          @{u.name}
          <button type="button" aria-label={`Hapus ${u.name}`} onClick={() => onChange(selected.filter((s) => s.id !== u.id))} className="rounded-full p-0.5 hover:bg-amber-100">
            <X className="size-3" />
          </button>
        </span>
      ))}
      {full ? (
        <span className="text-xs text-amber-700">Maksimal {MAX_MENTIONS} rekan per catatan.</span>
      ) : (
        <button
          type="button"
          aria-label="Sebut rekan"
          aria-expanded={open}
          onClick={toggle}
          className="inline-flex items-center gap-1 rounded-full border border-dashed border-amber-400 px-2 py-0.5 text-xs font-medium text-amber-700 hover:bg-amber-100"
        >
          <AtSign className="size-3" /> Tambah
        </button>
      )}
      {open && !full && (
        <div className="absolute left-0 top-full z-20 mt-1 w-72 rounded-lg border border-slate-200 bg-white p-2 shadow-lg">
          <input
            type="search"
            aria-label="Cari rekan"
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cari nama staf Viriya…"
            className="mb-2 w-full rounded-md border border-slate-200 px-2 py-1.5 text-sm outline-none focus:border-amber-400"
          />
          {error ? (
            <p className="px-1 py-2 text-xs text-rose-600">{error}</p>
          ) : all === null ? (
            <Loader2 className="m-2 size-4 animate-spin text-slate-400" />
          ) : options.length === 0 ? (
            <p className="px-1 py-2 text-xs text-slate-500">Tidak ada rekan yang cocok.</p>
          ) : (
            <ul role="listbox" aria-label="Rekan" className="max-h-56 overflow-y-auto">
              {options.map((u) => (
                <li key={u.id} role="option" aria-label={u.name} aria-selected={false} tabIndex={0} onClick={() => pick(u)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), pick(u))} className="cursor-pointer rounded-md px-2 py-1.5 text-sm text-slate-800 hover:bg-amber-50 focus:bg-amber-50 focus:outline-none">
                  <span className="block">{u.name}</span>
                  {u.team && <span className="block text-xs text-slate-500">{u.team}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
