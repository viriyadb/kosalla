"use client";

import React, { useEffect } from "react";
import { Lock } from "lucide-react";
import type { PortalProject } from "@/lib/projects";

export const PROJECT_LOCK_TEXT =
  "Organisasi Anda punya satu proyek, jadi tiket otomatis masuk ke proyek ini dan tidak bisa diganti.";
export const PROJECT_REQUIRED_TEXT = "Pilih proyek untuk tiket ini.";

/**
 * Proyek wajib (fitur A): organisasi dengan 2+ proyek aktif harus memilih;
 * 1 proyek terisi otomatis; tanpa proyek bebas. Server menegakkan aturan sama.
 */
export function projectError(projects: PortalProject[], value: number | null): string | null {
  const chosen = value !== null && projects.some((p) => p.id === value);
  return projects.length >= 2 && !chosen ? PROJECT_REQUIRED_TEXT : null;
}

/**
 * Pilihan proyek di form tiket baru (fitur 12 + fitur A).
 * Proyek ber-PM → tiket ke antrean PM; tanpa PM → divisi dari produk.
 */
export default function ProjectSelect({
  projects,
  value,
  onChange,
  className,
}: {
  projects: PortalProject[];
  value: number | null;
  onChange: (id: number | null) => void;
  className?: string;
}) {
  const locked = projects.length === 1;
  const lockedId = locked ? projects[0].id : null;

  // Satu proyek: isi otomatis (juga menimpa draf/template dengan proyek lain).
  useEffect(() => {
    if (lockedId !== null && value !== lockedId) onChange(lockedId);
  }, [lockedId, value, onChange]);

  // Proyek yang sudah tidak ada di daftar (draf lama) dianggap kosong.
  const current = projects.some((p) => p.id === value) ? value : null;
  const selected = projects.find((p) => p.id === current) ?? null;

  return (
    <div className="space-y-1">
      <div className="relative">
        <select
          id="ticket-project"
          aria-label="Proyek"
          className={className}
          value={current ?? ""}
          disabled={locked}
          required={projects.length >= 2}
          onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
        >
          {projects.length === 0 && <option value="">Tanpa proyek</option>}
          {projects.length >= 2 && (
            <option value="" disabled>
              Pilih proyek
            </option>
          )}
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        {locked && (
          <Lock
            role="img"
            aria-label="Proyek terkunci"
            className="pointer-events-none absolute right-8 top-1/2 size-4 -translate-y-1/2 text-teal-600"
          />
        )}
      </div>
      {locked && <p className="text-xs text-slate-500">{PROJECT_LOCK_TEXT}</p>}
      {selected && (
        <p className="text-xs text-slate-500">
          {selected.pm_name
            ? `Tiket diteruskan ke ${selected.pm_name} untuk ditentukan divisinya.`
            : "Proyek tanpa PM: tiket langsung ke divisi sesuai produk."}
        </p>
      )}
    </div>
  );
}
