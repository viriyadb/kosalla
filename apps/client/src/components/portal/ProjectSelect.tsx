"use client";

import React from "react";
import type { PortalProject } from "@/lib/projects";

/**
 * Pilihan proyek di form tiket baru (fitur 12). Menggantikan input teks bebas.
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
  const selected = projects.find((p) => p.id === value) ?? null;

  return (
    <div className="space-y-1">
      <select
        id="ticket-project"
        aria-label="Proyek"
        className={className}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
      >
        <option value="">Tanpa proyek</option>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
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
