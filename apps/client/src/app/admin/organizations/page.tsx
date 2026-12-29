"use client";

import { LIST_SURFACE } from "@/lib/surface";
import { useEffect, useState } from "react";
import { Building2 } from "lucide-react";
import { getOrganizations, createOrganization, deleteOrganization, updateOrganization } from "@/lib/organizations";
import { PageHead, StatCard, Field, adminInput, adminPrimaryBtn, adminGhostBtn } from "@/components/admin/ui";
import { SlideOver } from "@/components/admin/SlideOver";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { onest } from "@/lib/fonts";

type Org = { id: number; name: string };

/** Huruf besar/kecil dan spasi berlebih tidak dihitung saat mencocokkan nama. */
const samakan = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

export default function OrganizationsPage() {
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [listStatus, setListStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(""); // pesan berhasil di halaman

  // panel "Tambah organisasi": isian disimpan di sini, jadi tetap ada walau panel ditutup
  const [panelOpen, setPanelOpen] = useState(false);
  const [formError, setFormError] = useState("");
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");

  // ubah di tempat
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingName, setEditingName] = useState("");

  // hapus: nama organisasi harus diketik dulu
  const [deleting, setDeleting] = useState<Org | null>(null);
  const [deleteName, setDeleteName] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const canDelete = !!deleting && !deleteBusy && samakan(deleteName) === samakan(deleting.name);

  async function load() {
    setOrgs(await getOrganizations());
    setListStatus("ready");
  }

  useEffect(() => {
    load().catch((e: unknown) => {
      setError(e instanceof Error ? e.message : "Gagal memuat daftar organisasi.");
      setListStatus("failed");
    });
  }, []);

  async function reloadAfterChange() {
    try {
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat ulang daftar organisasi.");
    }
  }

  function openPanel() {
    setFormError("");
    setNotice("");
    setPanelOpen(true);
  }

  // Selama menyimpan panel tetap terbuka, supaya pesan galatnya tidak luput.
  function closePanel() {
    if (!creating) setPanelOpen(false);
  }

  async function onCreate() {
    setFormError("");
    if (!name.trim()) return setFormError("Nama organisasi wajib diisi.");

    try {
      setCreating(true);
      await createOrganization({ name: name.trim() });
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Gagal menambahkan organisasi.");
      return;
    } finally {
      setCreating(false);
    }

    // Sudah tersimpan: tutup panel dulu, supaya gagal memuat daftar tidak mengundang simpan dua kali.
    setPanelOpen(false);
    setError("");
    setNotice(`Organisasi ${name.trim()} berhasil ditambahkan.`);
    setName("");
    await reloadAfterChange();
  }

  function openDelete(org: Org) {
    setDeleteName("");
    setDeleteError("");
    setNotice("");
    setDeleting(org);
  }

  // Server menghapus permanen semua data milik organisasi (OrganizationController::purgeOrganization).
  async function onDelete() {
    if (!deleting || !canDelete) return;
    setDeleteError("");
    setDeleteBusy(true);
    try {
      await deleteOrganization(deleting.id);
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : "Gagal menghapus organisasi.");
      return;
    } finally {
      setDeleteBusy(false);
    }
    setDeleting(null);
    setError("");
    setNotice(`Organisasi ${deleting.name} sudah dihapus.`);
    await reloadAfterChange();
  }

  function startEdit(org: Org) {
    setEditingId(org.id);
    setEditingName(org.name);
  }

  function cancelEdit() {
    setEditingId(null);
    setEditingName("");
  }

  async function onUpdate() {
    if (!editingId) return;
    setError("");
    setNotice("");
    try {
      await updateOrganization(editingId, { name: editingName.trim() });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan organisasi.");
      return;
    }
    cancelEdit();
    await reloadAfterChange();
  }

  return (
    <>
      <div className="space-y-6">
        <PageHead
          title="Organisasi"
          subtitle="Perusahaan customer yang dilayani Viriya."
          action={
            <button type="button" className={adminPrimaryBtn} onClick={openPanel}>
              Tambah organisasi
            </button>
          }
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard
            icon={<Building2 className="size-5" />}
            tone="teal"
            value={listStatus === "ready" ? orgs.length : "–"}
            label="Total organisasi"
          />
        </div>

        {notice ? (
          <div role="status" className="rounded-[10px] bg-[var(--k-petrol-2)] px-4 py-3 text-sm font-semibold text-[var(--k-petrol)]">
            {notice}
          </div>
        ) : null}
        {error ? (
          <div role="alert" className="rounded-[10px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        ) : null}

        {/* Daftar */}
        <div className={LIST_SURFACE}>
          {orgs.length === 0 ? (
            <p className="border-b border-[var(--k-line)] py-8 text-center text-sm text-[var(--k-muted)]">
              {listStatus === "loading"
                ? "Memuat…"
                : listStatus === "failed"
                ? "Daftar organisasi belum bisa ditampilkan."
                : "Belum ada organisasi. Tambah organisasi pertama."}
            </p>
          ) : (
            <ul>
              {orgs.map((org) => (
                <li
                  key={org.id}
                  className="flex flex-col gap-3 border-b border-[var(--k-line)] py-4 sm:flex-row sm:items-center sm:gap-5"
                >
                  {editingId === org.id ? (
                    <>
                      <input
                        className={cn(adminInput, "sm:max-w-md sm:flex-1")}
                        aria-label="Nama organisasi"
                        value={editingName}
                        onChange={(e) => setEditingName(e.target.value)}
                        autoFocus
                      />
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className={adminPrimaryBtn} onClick={onUpdate}>
                          Simpan
                        </button>
                        <button type="button" className={adminGhostBtn} onClick={cancelEdit}>
                          Batal
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="min-w-0 break-words text-[15px] font-bold text-[var(--k-ink)] sm:flex-1">{org.name}</p>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className={adminGhostBtn} aria-label={`Ubah ${org.name}`} onClick={() => startEdit(org)}>
                          Ubah
                        </button>
                        <button
                          type="button"
                          className={cn(adminGhostBtn, "border-[var(--k-line)] text-[var(--k-signal)] hover:bg-red-50")}
                          aria-label={`Hapus ${org.name}`}
                          onClick={() => openDelete(org)}
                        >
                          Hapus
                        </button>
                      </div>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <SlideOver
        open={panelOpen}
        title="Tambah organisasi"
        onClose={closePanel}
        footer={
          <>
            {formError ? (
              <p role="alert" className="w-full rounded-[10px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {formError}
              </p>
            ) : null}
            <button type="button" className={adminGhostBtn} onClick={closePanel} disabled={creating}>
              Batal
            </button>
            <button type="button" className={adminPrimaryBtn} onClick={onCreate} disabled={creating}>
              {creating ? "Menyimpan…" : "Simpan"}
            </button>
          </>
        }
      >
        <Field label="Nama organisasi" htmlFor="org-name">
          <input
            id="org-name"
            className={adminInput}
            placeholder="mis. PT Sinar Niaga"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
      </SlideOver>

      <Dialog open={!!deleting} onOpenChange={(open) => !open && !deleteBusy && setDeleting(null)}>
        {deleting ? (
          // Dialog dirender di luar AdminShell: tema dan hurufnya dipasang lagi di sini.
          <DialogContent
            className={cn("portal-theme sm:max-w-md", onest.variable)}
            style={{ background: "#fff" }}
            showCloseButton={false}
          >
            <DialogHeader>
              <DialogTitle className="break-words leading-snug">Hapus organisasi {deleting.name}?</DialogTitle>
              <DialogDescription className="text-[var(--k-muted)]">
                Tiket, balasan, lampiran, kontrak, produk, lokasi, cabang, dan akun pengguna organisasi ini ikut terhapus dan
                tidak bisa dikembalikan.
              </DialogDescription>
            </DialogHeader>
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void onDelete();
              }}
            >
              <Field label="Ketik nama organisasi untuk menghapus" htmlFor="org-delete-name">
                <input
                  id="org-delete-name"
                  className={adminInput}
                  placeholder={deleting.name}
                  autoComplete="off"
                  value={deleteName}
                  onChange={(e) => setDeleteName(e.target.value)}
                  disabled={deleteBusy}
                />
              </Field>
              {deleteError ? (
                <p role="alert" className="rounded-[10px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {deleteError}
                </p>
              ) : null}
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" className={adminGhostBtn} onClick={() => setDeleting(null)} disabled={deleteBusy}>
                  Batal
                </button>
                <button
                  type="submit"
                  className={cn(adminPrimaryBtn, "bg-red-700 hover:bg-red-800 disabled:opacity-50")}
                  disabled={!canDelete}
                >
                  {deleteBusy ? "Menghapus…" : "Hapus permanen"}
                </button>
              </div>
            </form>
          </DialogContent>
        ) : null}
      </Dialog>
    </>
  );
}
