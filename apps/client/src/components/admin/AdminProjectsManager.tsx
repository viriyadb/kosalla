"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  createProject,
  getAdminProjects,
  getProjectFormOptions,
  updateProject,
  type AdminProject,
  type ProjectInput,
  type Ref,
} from "@/lib/projects";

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

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">Proyek dengan PM: tiketnya masuk ke Distribusi Tiket PM. Tanpa PM: divisi dari produk.</p>
        <button type="button" className="rounded-lg bg-teal-600 px-3 py-2 text-sm font-semibold text-white hover:bg-teal-700" onClick={() => setEditing("new")}>
          Tambah proyek
        </button>
      </div>
      {error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      {rows === null ? (
        !error && <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="px-4 py-3 font-semibold">Proyek</th>
                <th className="px-4 py-3 font-semibold">Organisasi</th>
                <th className="px-4 py-3 font-semibold">PM</th>
                <th className="px-4 py-3 font-semibold">Divisi</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    Belum ada proyek.
                  </td>
                </tr>
              ) : (
                rows.map((p) => (
                  <tr key={p.id} className="border-b border-slate-100 last:border-0">
                    <td className="px-4 py-3 font-medium text-slate-900">{p.name}</td>
                    <td className="px-4 py-3">{p.organization?.name ?? "–"}</td>
                    <td className="px-4 py-3">{p.pm?.name ?? "Tanpa PM"}</td>
                    <td className="px-4 py-3">
                      {p.team_groups.map((g) => (
                        <span key={g.id} className="mr-1 inline-flex rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs">
                          {g.name}
                        </span>
                      ))}
                    </td>
                    <td className="px-4 py-3">{p.is_active ? "Aktif" : "Nonaktif"}</td>
                    <td className="px-4 py-3">
                      <button type="button" className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50" onClick={() => setEditing(p)}>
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
          <DialogDescription>Divisi yang bisa dipilih hanya divisi yang sudah di-attach ke organisasi.</DialogDescription>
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
          <fieldset className="space-y-1">
            <legend className="font-semibold text-slate-700">Divisi yang terlibat</legend>
            {teams.length === 0 ? (
              <p className="text-xs text-slate-500">Pilih organisasi dulu, atau attach divisi ke organisasi ini di Organization Teams.</p>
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
          <div className="flex gap-2">
            <button
              type="button"
              className="rounded-lg bg-teal-600 px-3 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
              disabled={saving || !form.organization_id || !form.name.trim() || form.team_group_ids.length === 0}
              onClick={save}
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Simpan"}
            </button>
            <button type="button" className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-50" onClick={onClose}>
              Batal
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
