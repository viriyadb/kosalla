"use client";

import React, { useState } from "react";
import { X } from "lucide-react";
import { adminGhostBtn, adminPrimaryBtn } from "@/components/admin/ui";
import { durationLabel, saveSlaSettings, type SlaSettings, type SlaSettingsInput, type SlaUnit } from "@/lib/sla";
import { SURFACE } from "@/lib/surface";
import { cn } from "@/lib/utils";

const input = "w-20 rounded-md border border-slate-200 px-2 py-1.5 text-sm disabled:bg-slate-50";
const select = "rounded-md border border-slate-200 px-2 py-1.5 text-sm disabled:bg-slate-50";
const field = "h-9 rounded-md border border-slate-200 px-2 text-sm disabled:bg-slate-50";

/** Urutan tampil Senin … Minggu (0 = Minggu). */
const DAYS: Array<[number, string]> = [[1, "Sen"], [2, "Sel"], [3, "Rab"], [4, "Kam"], [5, "Jum"], [6, "Sab"], [0, "Min"]];
const DAY_LONG = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

/** "2026-12-25" → "Jumat 25 Des 2026". */
export function holidayLabel(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${DAY_LONG[new Date(y, m - 1, d).getDay()]} ${d} ${MONTHS[m - 1]} ${y}`;
}

function clock(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** "10 Des 2026 14.05" (WIB). */
function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  const date = d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" });
  const time = d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });
  return `${date} ${time}`;
}

/** Satu kelompok pengaturan dalam kotaknya sendiri. */
function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className={cn(SURFACE, "space-y-4 p-5")}>
      <h2 className="text-base font-bold text-[var(--k-ink)]">{title}</h2>
      {children}
    </section>
  );
}

/** Pengaturan SLA dua arah (fitur 18). Hanya superadmin yang bisa menyimpan; CEO melihat saja. */
export default function SlaSettingsForm({ value, onSaved }: { value: SlaSettings; onSaved: (s: SlaSettings) => void }) {
  const [form, setForm] = useState<SlaSettingsInput>({
    viriya_value: value.viriya_value,
    viriya_unit: value.viriya_unit,
    customer_value: value.customer_value,
    customer_unit: value.customer_unit,
    business_hours: value.business_hours,
    work_days: value.work_days,
    work_start: value.work_start,
    work_end: value.work_end,
    holidays: value.holidays,
    hold_reminder_days: value.hold_reminder_days ?? 1,
  });
  const [newHoliday, setNewHoliday] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState(false);
  const ro = !value.can_edit;

  const set = <K extends keyof SlaSettingsInput>(k: K, v: SlaSettingsInput[K]) => {
    setOk(false);
    // Pesan error lama hilang begitu isian diubah (revisi T12).
    setError("");
    setForm((f) => ({ ...f, [k]: v }));
  };

  const toggleDay = (d: number) =>
    set("work_days", form.work_days.includes(d) ? form.work_days.filter((x) => x !== d) : [...form.work_days, d].sort((a, b) => a - b));

  const addHoliday = () => {
    if (!newHoliday || form.holidays.includes(newHoliday)) return;
    set("holidays", [...form.holidays, newHoliday].sort());
    setNewHoliday("");
  };

  const perDay = Math.max(0, clock(form.work_end) - clock(form.work_start));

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
      <p className="text-[13px] text-slate-500">{hint}</p>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm text-[var(--k-muted)]">
        <p>Berlaku untuk semua organisasi.</p>
        {value.updated_by_name && value.updated_at && (
          <p>
            Terakhir diubah oleh <b className="text-slate-700">{value.updated_by_name}</b> · {fmtDateTime(value.updated_at)}
          </p>
        )}
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Block title="Target balasan">
          {row("viriya", "SLA Viriya", "Jam berjalan sejak pesan customer sampai Viriya membalas.")}
          {row("customer", "SLA customer", "Jam berjalan sejak balasan Viriya sampai customer membalas.")}
        </Block>

        <Block title="Cara menghitung dan pengingat">
      <fieldset className={ro ? "space-y-1 text-sm opacity-60 cursor-not-allowed" : "space-y-1 text-sm"} disabled={ro}>
        <legend className="sr-only">Cara menghitung</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="sla-mode" disabled={ro} checked={form.business_hours} onChange={() => set("business_hours", true)} />
          Jam kerja
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="sla-mode" disabled={ro} checked={!form.business_hours} onChange={() => set("business_hours", false)} />
          24 jam
        </label>
      </fieldset>
      {/* Revisi B3: pengingat lonceng, tidak memengaruhi penilaian SLA. */}
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-800">
          <span className="font-semibold">Pengingat bila belum ada kabar ke customer setelah</span>
          <span className="inline-flex items-center gap-2">
            <input
              type="number"
              min={1}
              max={10}
              aria-label="Hari pengingat"
              className={input}
              disabled={ro}
              value={form.hold_reminder_days ?? 1}
              onChange={(e) => set("hold_reminder_days", Number(e.target.value))}
            />
            <span>hari kerja</span>
          </span>
        </div>
        <p className="text-[13px] text-slate-500">Untuk balasan &quot;Masih kami kerjakan&quot;: PIC dan Team Lead mendapat lonceng sekali. Tidak dinilai sebagai SLA.</p>
      </div>

        </Block>

        {form.business_hours && (
          <>
          <Block title="Hari dan jam kerja (WIB)">
            <div className="flex flex-wrap gap-1.5">
              {DAYS.map(([d, name]) => {
                const on = form.work_days.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    disabled={ro}
                    aria-pressed={on}
                    onClick={() => toggleDay(d)}
                    className={cn(
                      "min-w-12 rounded-lg border px-3 py-1.5 text-sm font-semibold transition-colors disabled:opacity-60",
                      on ? "border-teal-600 bg-teal-600 text-white" : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                    )}
                  >
                    {name}
                  </button>
                );
              })}
            </div>
            <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <input type="time" step={900} aria-label="Jam mulai" className={field} disabled={ro} value={form.work_start} onChange={(e) => set("work_start", e.target.value)} />
              <span className="text-slate-500">sampai</span>
              <input type="time" step={900} aria-label="Jam selesai" className={field} disabled={ro} value={form.work_end} onChange={(e) => set("work_end", e.target.value)} />
              <span className="rounded-md bg-teal-50 px-2 py-1 text-xs font-semibold text-teal-700">1 hari kerja = {durationLabel(perDay)}</span>
            </div>
            <p className="text-[13px] text-slate-500">Berlaku sama untuk semua hari kerja. Target bersatuan &quot;hari&quot; memakai panjang 1 hari kerja ini.</p>
            </div>
          </Block>

          <Block title="Hari libur">
            <p className="text-[13px] text-slate-500">Tanggal ini tidak dihitung, sama seperti hari Minggu. Isi libur nasional dan cuti bersama.</p>
            {form.holidays.length === 0 ? (
              <p className="text-xs text-slate-400">Belum ada tanggal libur.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {form.holidays.map((h) => (
                  <span key={h} className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-1 pl-3 pr-1 text-xs font-medium text-slate-700">
                    {holidayLabel(h)}
                    {!ro && (
                      <button
                        type="button"
                        aria-label={`Hapus ${holidayLabel(h)}`}
                        onClick={() => set("holidays", form.holidays.filter((x) => x !== h))}
                        className="rounded-full p-0.5 text-slate-500 hover:bg-slate-200 hover:text-slate-800"
                      >
                        <X className="size-3" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
            )}
            {!ro && (
              <div className="flex flex-wrap items-center gap-2">
                <input type="date" aria-label="Tanggal libur baru" className={field} value={newHoliday} onChange={(e) => setNewHoliday(e.target.value)} />
                <button type="button" onClick={addHoliday} disabled={!newHoliday} className={adminGhostBtn}>
                  Tambah tanggal
                </button>
              </div>
            )}
          </Block>
          </>
        )}
      </div>

      <p className="text-[13px] text-slate-500">
        Catatan internal tidak menghentikan jam. Balasan yang ditandai &quot;masih kami kerjakan&quot; belum memindahkan giliran ke customer. Target dan jam kerja baru juga dipakai untuk menilai ulang giliran lama.
      </p>
      {ro ? (
        <p className="text-xs font-medium text-slate-500">Hanya Admin Viriya yang bisa mengubah target.</p>
      ) : (
        <div className="flex items-center gap-3">
          <button type="button" onClick={save} disabled={saving} className={adminPrimaryBtn}>
            Simpan
          </button>
          {ok && <span className="text-xs text-emerald-700">Tersimpan.</span>}
          {error && <span className="text-xs text-rose-700">{error}</span>}
        </div>
      )}

      {/* Revisi B12: riwayat perubahan pengaturan. */}
      {value.history && value.history.length > 0 && (
        <Block title="Riwayat perubahan">
          <ul className="space-y-1 text-xs text-slate-600">
            {value.history.map((h, i) => (
              <li key={i} className="grid gap-x-3 sm:grid-cols-[9rem_7rem_1fr]">
                <span className="text-slate-500">{h.at ? fmtDateTime(h.at) : "–"}</span>
                <span>{h.by ?? "–"}</span>
                <span>{h.changes.join(" · ")}</span>
              </li>
            ))}
          </ul>
        </Block>
      )}
    </div>
  );
}
