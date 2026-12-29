"use client";

import { LIST_SURFACE } from "@/lib/surface";
import { useEffect, useMemo, useRef, useState } from "react";
import { GitBranch } from "lucide-react";
import { getOrganizations } from "@/lib/organizations";
import {
  listBranches,
  createBranch,
  updateBranch,
  deleteBranch,
  type Branch,
  type BranchStatus,
} from "@/lib/branches";
import { PageHead, StatCard, Field, adminInput, adminPrimaryBtn, adminGhostBtn } from "@/components/admin/ui";
import { SlideOver } from "@/components/admin/SlideOver";
import { cn } from "@/lib/utils";

type Org = { id: number; name: string };

const badgeCls = "inline-block rounded-full px-3 py-1 text-[13px] font-bold";

export default function BranchesPage() {
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [selectedOrgId, setSelectedOrgId] = useState<number | null>(null);

  const [branches, setBranches] = useState<Branch[]>([]);
  const [listStatus, setListStatus] = useState<"loading" | "ready" | "failed">("loading");
  // Organisasi yang sedang ditampilkan: jawaban lama yang datang terlambat diabaikan.
  const shownOrgId = useRef<number | null>(null);

  // panel "Tambah cabang": isian disimpan di sini, jadi tetap ada walau panel ditutup
  const [panelOpen, setPanelOpen] = useState(false);
  const [formError, setFormError] = useState("");
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [address, setAddress] = useState("");
  const [status, setStatus] = useState<BranchStatus>("active");

  // ubah di tempat
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const [editCode, setEditCode] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [editStatus, setEditStatus] = useState<BranchStatus>("active");

  const [loading, setLoading] = useState(true); // daftar organisasi
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(""); // pesan berhasil di halaman

  const selectedOrg = useMemo(
    () => orgs.find((o) => o.id === selectedOrgId) ?? null,
    [orgs, selectedOrgId]
  );

  async function loadBranches(orgId: number) {
    const list = await listBranches(orgId);
    if (shownOrgId.current !== orgId) return;
    setBranches(list);
    setListStatus("ready");
  }

  useEffect(() => {
    (async () => {
      try {
        const list = await getOrganizations();
        setOrgs(list);
        if (list.length > 0) setSelectedOrgId(list[0].id);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Gagal memuat data.");
        setListStatus("failed");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!selectedOrgId) return;
    shownOrgId.current = selectedOrgId;
    setBranches([]);
    setListStatus("loading");
    setError("");
    setNotice("");
    loadBranches(selectedOrgId).catch((e: unknown) => {
      if (shownOrgId.current !== selectedOrgId) return;
      setError(e instanceof Error ? e.message : "Gagal memuat daftar cabang.");
      setListStatus("failed");
    });
  }, [selectedOrgId]);

  async function reloadAfterChange() {
    if (!selectedOrgId) return;
    try {
      await loadBranches(selectedOrgId);
    } catch (e) {
      if (shownOrgId.current === selectedOrgId) setError(e instanceof Error ? e.message : "Gagal memuat ulang daftar cabang.");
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
    if (!selectedOrgId) return setFormError("Pilih organisasi dulu.");
    if (!name.trim()) return setFormError("Nama cabang wajib diisi.");

    try {
      setCreating(true);
      await createBranch(selectedOrgId, {
        name: name.trim(),
        code: code.trim() || null,
        address: address.trim() || null,
        status,
      });
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Gagal menambahkan cabang.");
      return;
    } finally {
      setCreating(false);
    }

    // Sudah tersimpan: tutup panel dulu, supaya gagal memuat daftar tidak mengundang simpan dua kali.
    setPanelOpen(false);
    setError("");
    setNotice(`${name.trim()} berhasil ditambahkan.`);
    setName("");
    setCode("");
    setAddress("");
    setStatus("active");
    await reloadAfterChange();
  }

  function startEdit(b: Branch) {
    setEditingId(b.id);
    setEditName(b.name);
    setEditCode(b.code ?? "");
    setEditAddress(b.address ?? "");
    setEditStatus(b.status);
  }

  function cancelEdit() {
    setEditingId(null);
  }

  async function onUpdate(id: number) {
    setError("");
    setNotice("");
    if (!editName.trim()) return setError("Nama cabang wajib diisi.");

    try {
      await updateBranch(id, {
        name: editName.trim(),
        code: editCode.trim() || null,
        address: editAddress.trim() || null,
        status: editStatus,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan cabang.");
      return;
    }
    setEditingId(null);
    await reloadAfterChange();
  }

  async function onDelete(b: Branch) {
    if (
      !window.confirm(
        `Hapus ${b.name}? Tindakan ini tidak bisa dibatalkan. Lokasi di cabang ini tetap ada, tetapi tidak lagi punya cabang.`
      )
    )
      return;
    setError("");
    setNotice("");
    try {
      await deleteBranch(b.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menghapus cabang.");
      return;
    }
    await reloadAfterChange();
  }

  const needsOrg = !loading && !selectedOrgId;

  return (
    <>
      <div className="space-y-6">
        <PageHead
          title="Cabang"
          subtitle="Cabang milik tiap organisasi. Satu cabang menaungi beberapa lokasi."
          action={
            <div className="flex flex-col gap-1.5 sm:items-end">
              <button
                type="button"
                className={adminPrimaryBtn}
                onClick={openPanel}
                disabled={!selectedOrgId}
                aria-describedby={needsOrg ? "branch-add-hint" : undefined}
              >
                Tambah cabang
              </button>
              {needsOrg ? (
                <p id="branch-add-hint" className="text-sm text-[var(--k-muted)]">
                  Pilih organisasi dulu.
                </p>
              ) : null}
            </div>
          }
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard
            icon={<GitBranch className="size-5" />}
            tone="teal"
            value={listStatus === "ready" ? branches.length : "–"}
            label="Cabang di organisasi ini"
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

        {/* Saringan */}
        {orgs.length > 0 ? (
          <div className="sm:w-72">
            <Field label="Organisasi" htmlFor="branches-org">
              <select
                id="branches-org"
                className={adminInput}
                value={selectedOrgId ?? ""}
                onChange={(e) => setSelectedOrgId(Number(e.target.value))}
              >
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        ) : null}

        {/* Daftar */}
        <div className={LIST_SURFACE}>
          {branches.length === 0 ? (
            <p className="border-b border-[var(--k-line)] py-8 text-center text-sm text-[var(--k-muted)]">
              {listStatus === "failed"
                ? "Daftar cabang belum bisa ditampilkan."
                : needsOrg
                ? "Belum ada organisasi. Tambah dulu di halaman Organisasi."
                : listStatus === "loading"
                ? "Memuat…"
                : "Belum ada cabang. Tambah cabang pertama."}
            </p>
          ) : (
            <ul>
              {branches.map((b) => (
                <li key={b.id} className="border-b border-[var(--k-line)] py-4">
                  {editingId === b.id ? (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Field label="Nama cabang" htmlFor="branch-edit-name">
                          <input
                            id="branch-edit-name"
                            className={adminInput}
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            autoFocus
                          />
                        </Field>
                        <Field label="Kode" htmlFor="branch-edit-code">
                          <input
                            id="branch-edit-code"
                            className={adminInput}
                            value={editCode}
                            onChange={(e) => setEditCode(e.target.value)}
                          />
                        </Field>
                        <Field label="Alamat" htmlFor="branch-edit-address">
                          <input
                            id="branch-edit-address"
                            className={adminInput}
                            value={editAddress}
                            onChange={(e) => setEditAddress(e.target.value)}
                          />
                        </Field>
                        <Field label="Status" htmlFor="branch-edit-status">
                          <select
                            id="branch-edit-status"
                            className={adminInput}
                            value={editStatus}
                            onChange={(e) => setEditStatus(e.target.value as BranchStatus)}
                          >
                            <option value="active">Aktif</option>
                            <option value="inactive">Nonaktif</option>
                          </select>
                        </Field>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className={adminPrimaryBtn} onClick={() => onUpdate(b.id)}>
                          Simpan
                        </button>
                        <button type="button" className={adminGhostBtn} onClick={cancelEdit}>
                          Batal
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
                      <div className="min-w-0 sm:flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="min-w-0 break-words text-[15px] font-bold text-[var(--k-ink)]">{b.name}</span>
                          {b.code ? (
                            <span className={cn(badgeCls, "border border-[var(--k-line)] bg-white text-[var(--k-ink)]")}>{b.code}</span>
                          ) : null}
                          <span
                            className={cn(
                              badgeCls,
                              b.status === "active" ? "bg-[var(--k-petrol-2)] text-[var(--k-petrol)]" : "bg-slate-100 text-slate-700"
                            )}
                          >
                            {b.status === "active" ? "Aktif" : "Nonaktif"}
                          </span>
                        </div>
                        <p className="mt-1 break-words text-sm text-[var(--k-muted)]">
                          {`${b.locations_count ?? 0} lokasi${b.address ? ` · ${b.address}` : ""}`}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className={adminGhostBtn} aria-label={`Ubah ${b.name}`} onClick={() => startEdit(b)}>
                          Ubah
                        </button>
                        <button
                          type="button"
                          className={cn(adminGhostBtn, "border-[var(--k-line)] text-[var(--k-signal)] hover:bg-red-50")}
                          aria-label={`Hapus ${b.name}`}
                          onClick={() => onDelete(b)}
                        >
                          Hapus
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <SlideOver
        open={panelOpen}
        title="Tambah cabang"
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
        <div className="space-y-4">
          <p className="text-sm text-[var(--k-muted)]">
            Untuk organisasi <b className="text-[var(--k-ink)]">{selectedOrg?.name}</b>
          </p>
          <Field label="Nama cabang" required htmlFor="branch-name">
            <input
              id="branch-name"
              className={adminInput}
              placeholder="mis. Cabang Surabaya"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label="Kode (opsional)" htmlFor="branch-code">
            <input
              id="branch-code"
              className={adminInput}
              placeholder="mis. SBY"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </Field>
          <Field label="Alamat (opsional)" htmlFor="branch-address">
            <input
              id="branch-address"
              className={adminInput}
              placeholder="Alamat"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </Field>
          <Field label="Status" htmlFor="branch-status">
            <select
              id="branch-status"
              className={adminInput}
              value={status}
              onChange={(e) => setStatus(e.target.value as BranchStatus)}
            >
              <option value="active">Aktif</option>
              <option value="inactive">Nonaktif</option>
            </select>
          </Field>
        </div>
      </SlideOver>
    </>
  );
}
