"use client";

import { LIST_SURFACE } from "@/lib/surface";
import { useEffect, useMemo, useRef, useState } from "react";
import { getOrganizations } from "@/lib/organizations";
import { getLocations, createLocation, deleteLocation } from "@/lib/locations";
import { listBranches, type Branch } from "@/lib/branches";
import { PageHead, Field, adminInput, adminPrimaryBtn, adminGhostBtn } from "@/components/admin/ui";
import { SlideOver } from "@/components/admin/SlideOver";
import { cn } from "@/lib/utils";

type Org = { id: number; name: string };
type Loc = { id: number; organization_id: number; branch_id?: number | null; name: string; address?: string | null };
type LoadStatus = "loading" | "ready" | "failed";

export default function LocationsPage() {
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [selectedOrgId, setSelectedOrgId] = useState<number | null>(null);

  const [locs, setLocs] = useState<Loc[]>([]);
  const [listStatus, setListStatus] = useState<LoadStatus>("loading");
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchStatus, setBranchStatus] = useState<LoadStatus>("loading");
  // Organisasi yang sedang ditampilkan: jawaban lama yang datang terlambat diabaikan.
  const shownOrgId = useRef<number | null>(null);

  // panel "Tambah lokasi": isian disimpan di sini, jadi tetap ada walau panel ditutup
  const [panelOpen, setPanelOpen] = useState(false);
  const [formError, setFormError] = useState("");
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [branchId, setBranchId] = useState<number | "">("");

  const [loading, setLoading] = useState(true); // daftar organisasi
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(""); // pesan berhasil di halaman

  const selectedOrg = useMemo(
    () => orgs.find((o) => o.id === selectedOrgId) ?? null,
    [orgs, selectedOrgId]
  );

  async function loadLocs(orgId: number) {
    const list = await getLocations(orgId);
    if (shownOrgId.current !== orgId) return;
    setLocs(list);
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

  // muat ulang lokasi + cabang saat organisasi berganti
  useEffect(() => {
    if (!selectedOrgId) return;
    shownOrgId.current = selectedOrgId;
    setBranchId("");
    setLocs([]);
    setListStatus("loading");
    setBranches([]);
    setBranchStatus("loading");
    setError("");
    setNotice("");
    loadLocs(selectedOrgId).catch((e: unknown) => {
      if (shownOrgId.current !== selectedOrgId) return;
      setError(e instanceof Error ? e.message : "Gagal memuat daftar lokasi.");
      setListStatus("failed");
    });
    listBranches(selectedOrgId)
      .then((list) => {
        if (shownOrgId.current !== selectedOrgId) return;
        setBranches(list);
        setBranchStatus("ready");
      })
      .catch(() => {
        if (shownOrgId.current === selectedOrgId) setBranchStatus("failed");
      });
  }, [selectedOrgId]);

  async function reloadAfterChange() {
    if (!selectedOrgId) return;
    try {
      await loadLocs(selectedOrgId);
    } catch (e) {
      if (shownOrgId.current === selectedOrgId) setError(e instanceof Error ? e.message : "Gagal memuat ulang daftar lokasi.");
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
    if (!name.trim()) return setFormError("Nama lokasi wajib diisi.");

    try {
      setCreating(true);
      await createLocation(selectedOrgId, {
        name: name.trim(),
        address: address.trim() ? address.trim() : null,
        branch_id: branchId === "" ? null : Number(branchId),
      });
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Gagal menambahkan lokasi.");
      return;
    } finally {
      setCreating(false);
    }

    // Sudah tersimpan: tutup panel dulu, supaya gagal memuat daftar tidak mengundang simpan dua kali.
    setPanelOpen(false);
    setError("");
    setNotice(`Lokasi ${name.trim()} berhasil ditambahkan.`);
    setName("");
    setAddress("");
    setBranchId("");
    await reloadAfterChange();
  }

  async function onDelete(loc: Loc) {
    if (
      !window.confirm(
        `Hapus lokasi ${loc.name}? Tindakan ini tidak bisa dibatalkan. Tiket di lokasi ini tetap ada, tetapi tidak lagi punya lokasi.`
      )
    )
      return;
    setError("");
    setNotice("");
    try {
      await deleteLocation(loc.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menghapus lokasi.");
      return;
    }
    await reloadAfterChange();
  }

  function branchName(id: number): string | null {
    if (branchStatus === "loading") return null;
    return branches.find((b) => b.id === id)?.name ?? "Nama cabang tidak tersedia";
  }

  const needsOrg = !loading && !selectedOrgId;

  return (
    <>
      <div className="space-y-6">
        <PageHead
          title="Lokasi"
          subtitle="Tempat operasional customer, dikelompokkan per organisasi."
          action={
            <div className="flex flex-col gap-1.5 sm:items-end">
              <button
                type="button"
                className={adminPrimaryBtn}
                onClick={openPanel}
                disabled={!selectedOrgId}
                aria-describedby={needsOrg ? "location-add-hint" : undefined}
              >
                Tambah lokasi
              </button>
              {needsOrg ? (
                <p id="location-add-hint" className="text-sm text-[var(--k-muted)]">
                  Pilih organisasi dulu.
                </p>
              ) : null}
            </div>
          }
        />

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
            <Field label="Organisasi" htmlFor="locations-org">
              <select
                id="locations-org"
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
        <div>
          <div className={LIST_SURFACE}>
            {locs.length === 0 ? (
              <p className="border-b border-[var(--k-line)] py-8 text-center text-sm text-[var(--k-muted)]">
                {listStatus === "failed"
                  ? "Daftar lokasi belum bisa ditampilkan."
                  : needsOrg
                  ? "Belum ada organisasi. Tambah dulu di halaman Organisasi."
                  : listStatus === "loading"
                  ? "Memuat…"
                  : "Belum ada lokasi. Tambah lokasi pertama."}
              </p>
            ) : (
              <ul>
                {locs.map((loc) => {
                  const cabang = loc.branch_id ? branchName(loc.branch_id) : null;
                  return (
                    <li
                      key={loc.id}
                      className="flex flex-col gap-3 border-b border-[var(--k-line)] py-4 sm:flex-row sm:items-center sm:gap-5"
                    >
                      <div className="min-w-0 sm:flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="min-w-0 break-words text-[15px] font-bold text-[var(--k-ink)]">{loc.name}</span>
                          {cabang ? (
                            <span className="inline-block rounded-full bg-[var(--k-petrol-2)] px-3 py-1 text-[13px] font-bold text-[var(--k-petrol)]">
                              {cabang}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1 break-words text-sm text-[var(--k-muted)]">{loc.address || "Belum ada alamat"}</p>
                      </div>
                      <div>
                        <button
                          type="button"
                          className={cn(adminGhostBtn, "border-[var(--k-line)] text-[var(--k-signal)] hover:bg-red-50")}
                          aria-label={`Hapus ${loc.name}`}
                          onClick={() => onDelete(loc)}
                        >
                          Hapus
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          {locs.length > 0 ? <p className="mt-4 text-sm text-[var(--k-muted)]">{`${locs.length} lokasi`}</p> : null}
        </div>
      </div>

      <SlideOver
        open={panelOpen}
        title="Tambah lokasi"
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
          <Field label="Nama lokasi" htmlFor="location-name">
            <input
              id="location-name"
              className={adminInput}
              placeholder="mis. Kantor Pusat"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label="Alamat (opsional)" htmlFor="location-address">
            <input
              id="location-address"
              className={adminInput}
              placeholder="Alamat"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </Field>
          <Field label="Cabang (opsional)" htmlFor="location-branch">
            <select
              id="location-branch"
              className={adminInput}
              value={branchId}
              onChange={(e) => setBranchId(e.target.value ? Number(e.target.value) : "")}
              disabled={branches.length === 0}
            >
              <option value="">
                {branchStatus === "loading"
                  ? "Memuat cabang…"
                  : branchStatus === "failed"
                  ? "Daftar cabang gagal dimuat"
                  : branches.length === 0
                  ? "Belum ada cabang di organisasi ini"
                  : "Tanpa cabang"}
              </option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                  {b.code ? ` (${b.code})` : ""}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </SlideOver>
    </>
  );
}
