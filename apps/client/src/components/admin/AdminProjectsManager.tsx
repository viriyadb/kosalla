"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CircleCheck, FolderKanban, List, Loader2, Plus, UserRound, UsersRound } from "lucide-react";
import { RowIcon, SectionCard, StatCard, adminGhostBtn, adminPrimaryBtn } from "@/components/admin/ui";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  createProject,
  getAdminProjects,
  getProjectFormOptions,
  projectStats,
  updateProject,
  type AdminProject,
  type ProjectInput,
  type Ref,
} from "@/lib/projects";
import { cn } from "@/lib/utils";
import { RT } from "@/lib/responsive-table";

const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30";

/** Data Proyek (fitur 12): Admin mengatur organisasi, PM, divisi, dan status proyek. */
export default function AdminProjectsManager() {
  const [rows, setRows] = useState<AdminProject[] | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<AdminProject | "new" | null>(null);

  const load = useCallback(() => {
    getAdminProjects()
      .then(setRows)
      .catch((e) => setError(e instanceof Error ? e.message : "Gagal memuat proyek."));
  }, []);

  useEffect(load, [load]);

  const s = rows ? projectStats(rows) : null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard icon={<FolderKanban className="size-5" />} tone="teal" value={s ? s.total : "…"} label="Total proyek" />
        <StatCard icon={<UserRound className="size-5" />} tone="sky" value={s ? s.withPm : "…"} label="Dengan PM" />
        <StatCard icon={<UsersRound className="size-5" />} tone="slate" value={s ? s.withoutPm : "…"} label="Tanpa PM" />
        <StatCard icon={<CircleCheck className="size-5" />} tone="emerald" value={s ? s.active : "…"} label="Aktif" />
      </div>
      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      <SectionCard
        icon={<List className="size-4" />}
        title="Daftar proyek"
        subtitle={rows ? `${rows.length} entri` : undefined}
        action={
          <button type="button" className={adminPrimaryBtn} onClick={() => setEditing("new")}>
            <Plus className="size-4" />
            Tambah proyek
          </button>
        }
      >
      {rows === null ? (
        !error && <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-400" />
      ) : (
        <div className="-mx-5 -my-5 overflow-x-auto">
          <table className={RT.table}>
            <thead className={RT.head}>
              <tr className="bg-slate-50/70 text-left text-[11px] uppercase tracking-widest text-slate-500">
                <th className="px-5 py-3 font-semibold">Proyek</th>
                <th className="px-5 py-3 font-semibold">Organisasi</th>
                <th className="px-5 py-3 font-semibold">PM</th>
                <th className="px-5 py-3 font-semibold">Divisi</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody className={RT.body}>
              {rows.length === 0 ? (
                <tr className={RT.emptyRow}>
                  <td colSpan={6} className={cn(RT.emptyCell, "px-5 py-8 text-center text-slate-400")}>
                    Belum ada proyek.
                  </td>
                </tr>
              ) : (
                rows.map((p) => (
                  <tr key={p.id} className={RT.row}>
                    <td className={RT.main}>
                      <div className="flex items-center gap-3">
                        <RowIcon icon={<FolderKanban className="size-4" />} />
                        <span className="font-semibold text-slate-900">{p.name}</span>
                      </div>
                    </td>
                    <td className={cn(RT.cell, "text-slate-600")}>{p.organization?.name ?? "–"}</td>
                    <td className={RT.cell}>{p.pm ? <span className="font-semibold text-teal-700">{p.pm.name}</span> : <span className="text-slate-400">Tanpa PM</span>}</td>
                    <td className={RT.cell}>
                      {p.team_groups.map((g) => (
                        <span key={g.id} className="mr-1 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                          {g.name}
                        </span>
                      ))}
                    </td>
                    <td className={RT.cell}>
                      <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide", p.is_active ? "bg-green-50 text-green-700" : "bg-rose-50 text-rose-600")}>
                        {p.is_active ? "Aktif" : "Nonaktif"}
                      </span>
                    </td>
                    <td className={cn(RT.cell, "ml-auto md:text-right")}>
                      <button type="button" className={adminGhostBtn} onClick={() => setEditing(p)}>
                        Ubah
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
      </SectionCard>

      {editing && (
        <ProjectDialog
          project={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function ProjectDialog({ project, onClose, onSaved }: { project: AdminProject | null; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState<ProjectInput>({
    organization_id: project?.organization?.id ?? 0,
    name: project?.name ?? "",
    pm_user_id: project?.pm?.id ?? null,
    team_group_ids: project?.team_groups.map((g) => g.id) ?? [],
    is_active: project?.is_active ?? true,
  });
  const [orgs, setOrgs] = useState<Ref[]>([]);
  const [staff, setStaff] = useState<Ref[]>([]);
  const [teams, setTeams] = useState<Ref[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    getProjectFormOptions(form.organization_id || null)
      .then((o) => {
        if (!alive) return;
        setOrgs(o.organizations);
        setStaff(o.staff);
        setTeams(o.teams);
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : "Gagal memuat pilihan."));
    return () => {
      alive = false;
    };
  }, [form.organization_id]);

  function toggleTeam(id: number) {
    setForm((f) => ({ ...f, team_group_ids: f.team_group_ids.includes(id) ? f.team_group_ids.filter((x) => x !== id) : [...f.team_group_ids, id] }));
  }

  async function save() {
    setSaving(true);
    setError("");
    try {
      if (project) await updateProject(project.id, form);
      else await createProject(form);
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{project ? "Ubah proyek" : "Tambah proyek"}</DialogTitle>
          <DialogDescription>Divisi yang bisa dipilih hanya divisi yang sudah dihubungkan ke organisasi.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 text-sm">
          <label className="grid gap-1 font-semibold text-slate-700">
            Organisasi
            <select
              className={inputCls}
              value={form.organization_id || ""}
              onChange={(e) => setForm((f) => ({ ...f, organization_id: Number(e.target.value) || 0, team_group_ids: [] }))}
            >
              <option value="">Pilih organisasi…</option>
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 font-semibold text-slate-700">
            Nama proyek
            <input className={inputCls} maxLength={150} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          </label>
          <label className="grid gap-1 font-semibold text-slate-700">
            PM (opsional)
            <select
              className={inputCls}
              value={form.pm_user_id ?? ""}
              onChange={(e) => setForm((f) => ({ ...f, pm_user_id: e.target.value ? Number(e.target.value) : null }))}
            >
              <option value="">Tanpa PM</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          {/* Revisi B5: ke mana tiket antrean pergi bila PM diubah. */}
          {project && (project.waiting_count ?? 0) > 0 && form.pm_user_id !== (project.pm?.id ?? null) && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-800">
              <p className="font-semibold">{project.waiting_count} tiket masih menunggu distribusi di proyek ini.</p>
              <p>
                {form.pm_user_id
                  ? `Setelah disimpan, tiket itu pindah ke antrean ${staff.find((s) => s.id === form.pm_user_id)?.name ?? "PM baru"}, dan PM baru mendapat lonceng.`
                  : "Setelah disimpan, tiket itu langsung diarahkan ke divisi produknya dan mendapat PIC otomatis. Tercatat di riwayat tiket."}
              </p>
            </div>
          )}
          <fieldset className="space-y-1">
            <legend className="font-semibold text-slate-700">Divisi yang terlibat</legend>
            {teams.length === 0 ? (
              <p className="text-xs text-slate-500">Pilih organisasi dulu, atau hubungkan divisi ke organisasi ini di Tim organisasi.</p>
            ) : (
              teams.map((t) => (
                <label key={t.id} className="flex items-center gap-2">
                  <input type="checkbox" checked={form.team_group_ids.includes(t.id)} onChange={() => toggleTeam(t.id)} />
                  {t.name}
                </label>
              ))
            )}
          </fieldset>
          <label className="flex items-center gap-2 font-semibold text-slate-700">
            <input type="checkbox" checked={form.is_active} onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))} />
            Aktif
          </label>
          {error && <p className="text-rose-700">{error}</p>}
          {/* Urutan & posisi sama dengan dialog lain: Batal lalu Simpan, rata kanan (revisi T11). */}
          <div className="flex justify-end gap-2">
            <button type="button" className={adminGhostBtn} onClick={onClose}>
              Batal
            </button>
            <button
              type="button"
              className={adminPrimaryBtn}
              disabled={saving || !form.organization_id || !form.name.trim() || form.team_group_ids.length === 0}
              onClick={save}
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Simpan"}
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
