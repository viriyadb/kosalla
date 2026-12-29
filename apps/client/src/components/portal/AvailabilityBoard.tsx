"use client";

import React, { useEffect, useState } from "react";
import { Loader2, UsersRound } from "lucide-react";
import {
  UNAVAILABLE_REASONS,
  getMemberTickets,
  markAvailable,
  markUnavailable,
  previewReassign,
  saveReassign,
  todayJakarta,
  type AvailabilityMember,
  type AvailabilityTeam,
  type MemberTicket,
  type ReassignMode,
  type ReassignPlanItem,
} from "@/lib/availability";
import { SlideOver } from "@/components/admin/SlideOver";
import { SURFACE } from "@/lib/surface";
import { cn } from "@/lib/utils";
import { RT } from "@/lib/responsive-table";
import { PRIORITY_CLS, priorityLabel } from "@/lib/priority";

const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30";
const btnCls = "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50";
const primaryCls = "rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50";

/** "Andi Engineer" → "AE". */
function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
}

function lastLabel(iso: string | null) {
  if (!iso) return "Belum pernah";
  return new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}

function plusDays(ymd: string, days: number) {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const savePanelCls =
  "inline-flex min-h-11 items-center rounded-[10px] bg-[var(--k-petrol)] px-5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50";
const cancelPanelCls =
  "inline-flex min-h-11 items-center rounded-[10px] border border-[var(--k-line)] bg-white px-5 text-sm font-semibold text-[var(--k-ink)] hover:bg-[var(--k-paper)]";

type Target = { team: AvailabilityTeam; member: AvailabilityMember };

/**
 * Ketersediaan PIC (fitur 10): beban tiap anggota, tandai tidak tersedia s.d.
 * tanggal, tandai tersedia, dan alihkan tiket aktif dengan perkiraan hasil.
 */
export default function AvailabilityBoard({ teams, onChanged }: { teams: AvailabilityTeam[]; onChanged: () => void }) {
  const [away, setAway] = useState<Target | null>(null);
  const [move, setMove] = useState<Target | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState("");

  if (teams.length === 0) {
    return <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Anda bukan Team Lead divisi mana pun.</p>;
  }

  async function back(team: AvailabilityTeam, m: AvailabilityMember) {
    setBusyId(m.user_id);
    setError("");
    try {
      await markAvailable(team.id, m.user_id);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      {teams.map((team) => {
        const max = Math.max(4, ...team.members.map((m) => m.active_count));
        return (
          <section key={team.id} className={cn(SURFACE, "overflow-hidden")}>
            <header className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
              <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-600">
                <UsersRound className="size-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-xs font-bold uppercase tracking-widest text-slate-600">{team.name}</h2>
                <p className="mt-0.5 text-xs text-slate-400">Tandai anggota yang tidak tersedia, lalu alihkan tiket aktifnya.</p>
              </div>
            </header>
            <div className="overflow-x-auto">
              <table className={RT.table}>
                <thead className={RT.head}>
                  <tr className="bg-slate-50/70 text-left text-[11px] uppercase tracking-widest text-slate-500">
                    <th className="px-5 py-3 font-semibold">Anggota</th>
                    <th className="px-5 py-3 font-semibold">Ketersediaan</th>
                    <th className="px-5 py-3 font-semibold">Tiket aktif</th>
                    <th className="px-5 py-3 font-semibold">Terakhir dapat tiket</th>
                    <th className="px-5 py-3 font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className={RT.body}>
                  {team.members.map((m) => (
                    <tr key={m.user_id} className={cn(RT.row, "md:align-top")}>
                      <td className={RT.main}>
                        <div className="flex items-center gap-3">
                          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-teal-600 text-xs font-bold text-white">{initials(m.name)}</span>
                          <span className="min-w-0">
                            <span className="block font-semibold text-slate-900">{m.name}</span>
                            <span className="text-xs text-slate-500">{m.is_lead ? "Team Lead" : "Engineer"}</span>
                          </span>
                        </div>
                      </td>
                      <td className={RT.cell}>
                        <span
                          className={cn(
                            "inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold",
                            m.available ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-amber-200 bg-amber-50 text-amber-700"
                          )}
                        >
                          {m.status}
                        </span>
                        {!m.available && m.unavailable_note && <span className="mt-1 block text-xs text-slate-500">{m.unavailable_note}</span>}
                      </td>
                      <td className={RT.cell}>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold tabular-nums">{m.active_count}</span>
                          <span className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100">
                            <span className="block h-full bg-teal-500" style={{ width: `${(m.active_count / max) * 100}%` }} />
                          </span>
                        </div>
                      </td>
                      <td className={cn(RT.cell, "text-slate-700")}>{lastLabel(m.last_assigned_at)}</td>
                      <td className={cn(RT.cell, "w-full md:w-auto")}>
                        <div className="flex flex-wrap gap-2">
                          {m.available ? (
                            // Lebar tetap: tombol "Alihkan tiket aktif" sejajar antarbaris.
                            <button type="button" className={cn(btnCls, "w-44 text-center")} onClick={() => setAway({ team, member: m })}>
                              Tandai tidak tersedia
                            </button>
                          ) : (
                            <button type="button" className={cn(btnCls, "w-44 text-center")} disabled={busyId === m.user_id} onClick={() => back(team, m)}>
                              Tandai tersedia
                            </button>
                          )}
                          {m.active_count > 0 && (
                            <button type="button" className={primaryCls} onClick={() => setMove({ team, member: m })}>
                              Alihkan tiket aktif
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="border-t border-slate-100 bg-slate-50/60 px-5 py-3 text-xs text-slate-500">
              Status kembali sendiri. Setelah tanggal &quot;tidak tersedia sampai&quot; lewat, anggota otomatis dihitung lagi oleh PIC otomatis.
            </p>
          </section>
        );
      })}

      {away && <AwayDialog target={away} onClose={() => setAway(null)} onSaved={() => { setAway(null); onChanged(); }} />}
      {move && <MoveDialog target={move} onClose={() => setMove(null)} onSaved={() => { setMove(null); onChanged(); }} />}
    </div>
  );
}

function AwayDialog({ target, onClose, onSaved }: { target: Target; onClose: () => void; onSaved: () => void }) {
  const today = todayJakarta();
  const [until, setUntil] = useState(plusDays(today, 1));
  const [reason, setReason] = useState<string>(UNAVAILABLE_REASONS[0]);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const first = target.member.name.split(" ")[0];

  async function save() {
    setSaving(true);
    setError("");
    try {
      await markUnavailable(target.team.id, target.member.user_id, { until, reason, note });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <SlideOver
      open
      title={`Tandai ${target.member.name} tidak tersedia`}
      onClose={onClose}
      footer={
        <>
          {error && <p className="w-full text-sm text-rose-700">{error}</p>}
          <button type="button" className={cancelPanelCls} onClick={onClose}>
            Batal
          </button>
          <button type="button" className={savePanelCls} disabled={saving || !until} onClick={save}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Simpan"}
          </button>
        </>
      }
    >
      <p className="mb-5 text-sm text-[var(--k-muted)]">
        Selama tidak tersedia, {first} dilewati PIC otomatis. Tiket aktifnya tidak pindah sendiri; pakai &quot;Alihkan tiket aktif&quot;.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-semibold text-slate-700">
          Sampai tanggal
          <input type="date" className={inputCls} min={today} value={until} onChange={(e) => setUntil(e.target.value)} />
        </label>
        <label className="grid gap-1 text-sm font-semibold text-slate-700">
          Alasan
          <select className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)}>
            {UNAVAILABLE_REASONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold text-slate-700 sm:col-span-2">
          Catatan (opsional)
          <input className={inputCls} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>
    </SlideOver>
  );
}

function MoveDialog({ target, onClose, onSaved }: { target: Target; onClose: () => void; onSaved: () => void }) {
  const { team, member } = target;
  const others = team.members.filter((m) => m.available && m.user_id !== member.user_id);
  // Tidak ada penerima: jangan minta perkiraan, jelaskan sebabnya.
  const alone = others.length === 0;
  const [tickets, setTickets] = useState<MemberTicket[] | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [mode, setMode] = useState<ReassignMode>("auto");
  const [toUserId, setToUserId] = useState<number | null>(others[0]?.user_id ?? null);
  const [plan, setPlan] = useState<ReassignPlanItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    getMemberTickets(team.id, member.user_id)
      .then((rows) => {
        if (!alive) return;
        setTickets(rows);
        setPicked(rows.map((t) => t.id));
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : "Gagal memuat tiket."));
    return () => {
      alive = false;
    };
  }, [team.id, member.user_id]);

  useEffect(() => {
    if (tickets === null || alone) return;
    let alive = true;
    if (picked.length === 0) {
      setPlan([]);
      return;
    }
    previewReassign(team.id, member.user_id, { ticketIds: picked, mode, toUserId: mode === "one" ? toUserId : null })
      .then((p) => {
        if (!alive) return;
        setPlan(p);
        setError("");
      })
      .catch((e) => {
        if (!alive) return;
        setPlan([]);
        setError(e instanceof Error ? e.message : "Perkiraan gagal dihitung.");
      });
    return () => {
      alive = false;
    };
  }, [tickets, alone, picked, mode, toUserId, team.id, member.user_id]);

  function toggle(id: number) {
    setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  }

  async function save() {
    setSaving(true);
    setError("");
    try {
      await saveReassign(team.id, member.user_id, { ticketIds: picked, mode, toUserId: mode === "one" ? toUserId : null });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan.");
    } finally {
      setSaving(false);
    }
  }

  const allPicked = tickets !== null && picked.length === tickets.length;
  const planOf = new Map(plan.map((p) => [p.ticket_id, p]));

  return (
    <SlideOver
      wide
      open
      title={`Alihkan tiket aktif ${member.name}`}
      onClose={onClose}
      footer={
        <>
          {error && <p className="w-full text-sm text-rose-700">{error}</p>}
          <p className="mr-auto self-center text-[13px] text-[var(--k-muted)]">Tiap pergantian PIC tercatat di riwayat tiketnya.</p>
          <button type="button" className={cancelPanelCls} onClick={onClose}>
            Batal
          </button>
          <button type="button" className={savePanelCls} disabled={saving || plan.length === 0} onClick={save}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Simpan pengalihan"}
          </button>
        </>
      }
    >
      <div className="space-y-6 text-sm" data-testid="reassign-scroll">
        {alone ? (
          <p className="rounded-[10px] border border-amber-200 bg-amber-50 px-4 py-3 text-amber-800">
            {`Tidak ada anggota lain yang tersedia di ${team.name}, jadi tiketnya belum bisa dialihkan. Tandai anggota lain tersedia dulu. Tiket customer juga bisa dilempar ke divisi lain dari halaman tiketnya.`}
          </p>
        ) : (
          <fieldset>
            <legend className="text-base font-bold text-[var(--k-ink)]">Cara membagi</legend>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <ModeCard checked={mode === "auto"} onChange={() => setMode("auto")} title="Bagi otomatis" text="Mulai prioritas tertinggi, ke anggota dengan beban paling ringan." />
              <ModeCard checked={mode === "one"} onChange={() => setMode("one")} title="Semua ke satu orang" text="Anda memilih sendiri penerimanya." />
            </div>
            {mode === "one" && (
              <label className="mt-3 grid gap-1 font-semibold text-[var(--k-ink)]">
                Anggota tujuan
                <select
                  className="min-h-11 w-full rounded-[10px] border border-[var(--k-line)] bg-white px-3 font-normal focus:border-[var(--k-petrol)] focus:outline-none"
                  value={toUserId ?? ""}
                  onChange={(e) => setToUserId(e.target.value ? Number(e.target.value) : null)}
                >
                  {others.map((m) => (
                    <option key={m.user_id} value={m.user_id}>
                      {`${m.name} (${m.active_count} tiket aktif)`}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </fieldset>
        )}

        <section>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-[var(--k-ink)]">{alone ? "Tiket aktif" : "Tiket yang dipindah"}</h3>
            {tickets !== null && !alone && (
              <div className="flex items-center gap-3">
                <span className="tabular-nums text-[var(--k-muted)]">{`${picked.length} dari ${tickets.length} dipilih`}</span>
                <button
                  type="button"
                  className="min-h-11 font-semibold text-[var(--k-petrol)] hover:underline"
                  onClick={() => setPicked(allPicked ? [] : tickets.map((t) => t.id))}
                >
                  {allPicked ? "Kosongkan" : "Pilih semua"}
                </button>
              </div>
            )}
          </div>
          {tickets === null ? (
            <Loader2 className="mt-3 h-4 w-4 animate-spin text-slate-400" />
          ) : (
            <ul className="mt-2 divide-y divide-[var(--k-line)] rounded-2xl border border-[var(--k-line)]">
              {tickets.map((t) => {
                const on = picked.includes(t.id);
                const to = on ? planOf.get(t.id) : undefined;
                return (
                  <li key={t.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
                    <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        className="mt-1 size-4 shrink-0 accent-[var(--k-petrol)]"
                        checked={on && !alone}
                        disabled={alone}
                        onChange={() => toggle(t.id)}
                      />
                      <span className="min-w-0">
                        <span className="block break-words text-[15px] font-semibold text-[var(--k-ink)]">{t.subject}</span>
                        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-[var(--k-muted)]">
                          <span className="whitespace-nowrap">{t.ticket_number ?? `#${t.id}`}</span>
                          <span className={cn("rounded-full border px-2 py-0.5 text-xs font-semibold", PRIORITY_CLS[t.priority] ?? PRIORITY_CLS.low)}>
                            {priorityLabel(t.priority)}
                          </span>
                          {t.organization && <span>{t.organization}</span>}
                        </span>
                      </span>
                    </label>
                    {!alone && (
                      <span className="pl-7 sm:w-40 sm:shrink-0 sm:pl-0 sm:text-right">
                        {to ? (
                          <>
                            <span className="block text-xs text-[var(--k-muted)]">Pindah ke</span>
                            <span className="block font-semibold text-[var(--k-petrol)]">{to.to_name}</span>
                            <span className="block text-xs text-[var(--k-muted)]">jadi {to.to_active_after} tiket aktif</span>
                          </>
                        ) : (
                          <span className="text-[var(--k-muted)]">{on ? "…" : "Tidak dipindah"}</span>
                        )}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </SlideOver>
  );
}

/** Pilihan cara membagi; seluruh kotak bisa diklik. */
function ModeCard({ checked, onChange, title, text }: { checked: boolean; onChange: () => void; title: string; text: string }) {
  return (
    <label
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition-colors",
        checked ? "border-[var(--k-petrol)] bg-[var(--k-petrol-2)]" : "border-[var(--k-line)] bg-white hover:bg-[var(--k-paper)]",
      )}
    >
      <input type="radio" name="mv-mode" className="mt-1 size-4 shrink-0 accent-[var(--k-petrol)]" checked={checked} onChange={onChange} />
      <span>
        <span className="block font-bold text-[var(--k-ink)]">{title}</span>
        <span className="mt-0.5 block text-[13px] text-[var(--k-muted)]">{text}</span>
      </span>
    </label>
  );
}
