"use client";

import React, { useState } from "react";
import { saveSlaSettings, type SlaSettings, type SlaSettingsInput, type SlaUnit } from "@/lib/sla";

const input = "w-20 rounded-md border border-slate-200 px-2 py-1.5 text-sm disabled:bg-slate-50";
const select = "rounded-md border border-slate-200 px-2 py-1.5 text-sm disabled:bg-slate-50";

/** Pengaturan SLA dua arah (fitur 18). Hanya superadmin yang bisa menyimpan; CEO melihat saja. */
export default function SlaSettingsForm({ value, onSaved }: { value: SlaSettings; onSaved: (s: SlaSettings) => void }) {
  const [form, setForm] = useState<SlaSettingsInput>({
    viriya_value: value.viriya_value,
    viriya_unit: value.viriya_unit,
    customer_value: value.customer_value,
    customer_unit: value.customer_unit,
    business_hours: value.business_hours,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState(false);
  const ro = !value.can_edit;

  const set = <K extends keyof SlaSettingsInput>(k: K, v: SlaSettingsInput[K]) => {
    setOk(false);
    setForm((f) => ({ ...f, [k]: v }));
  };

  async function save() {
    setSaving(true);
    setError("");
    try {
      onSaved(await saveSlaSettings(form));
      setOk(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan.");
    } finally {
      setSaving(false);
    }
  }

  const row = (side: "viriya" | "customer", label: string, hint: string) => (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2 text-sm text-slate-800">
        <span className="font-semibold">{label}: membalas dalam</span>
        <input
          type="number"
          min={1}
          aria-label={`Target ${label}`}
          className={input}
          disabled={ro}
          value={form[`${side}_value`]}
          onChange={(e) => set(`${side}_value`, Number(e.target.value))}
        />
        <select aria-label={`Satuan ${label}`} className={select} disabled={ro} value={form[`${side}_unit`]} onChange={(e) => set(`${side}_unit`, e.target.value as SlaUnit)}>
          <option value="jam">jam</option>
          <option value="hari">hari</option>
        </select>
      </div>
      <p className="text-xs text-slate-500">{hint}</p>
    </div>
  );

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
      {row("viriya", "SLA Viriya", "Jam berjalan sejak pesan customer sampai Viriya membalas.")}
      {row("customer", "SLA customer", "Jam berjalan sejak balasan Viriya sampai customer membalas.")}
      <fieldset className="space-y-1 text-sm" disabled={ro}>
        <legend className="font-semibold text-slate-800">Cara menghitung</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="sla-mode" checked={form.business_hours} onChange={() => set("business_hours", true)} />
          Jam kerja (Senin–Jumat 08.00–17.00, 1 hari = 9 jam kerja)
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="sla-mode" checked={!form.business_hours} onChange={() => set("business_hours", false)} />
          24 jam
        </label>
      </fieldset>
      <p className="text-xs text-slate-500">
        Catatan internal tidak menghentikan jam. Balasan yang ditandai &quot;masih kami kerjakan&quot; belum memindahkan giliran ke customer. Target baru juga dipakai untuk menilai ulang giliran lama.
      </p>
      {ro ? (
        <p className="text-xs font-medium text-slate-500">Hanya Admin Viriya yang bisa mengubah target.</p>
      ) : (
        <div className="flex items-center gap-3">
          <button type="button" onClick={save} disabled={saving} className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60">
            Simpan
          </button>
          {ok && <span className="text-xs text-emerald-700">Tersimpan.</span>}
          {error && <span className="text-xs text-rose-700">{error}</span>}
        </div>
      )}
    </div>
  );
}
