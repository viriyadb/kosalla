"use client";

import { LIST_SURFACE } from "@/lib/surface";
import { useEffect, useMemo, useRef, useState } from "react";
import { Package } from "lucide-react";
import { getOrganizations } from "@/lib/organizations";
import {
  getInventoryItemsByOrg,
  createInventoryItem,
  deleteInventoryItem,
  getMasterProducts,
  type InventoryItem,
  type MasterProduct,
} from "@/lib/inventory-items";
import { PageHead, StatCard, Field, TruncatedNote, adminInput, adminPrimaryBtn, adminGhostBtn } from "@/components/admin/ui";
import { SlideOver } from "@/components/admin/SlideOver";
import { cn } from "@/lib/utils";

type Org = { id: number; name: string };

export default function ProductTypesPage() {
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [orgId, setOrgId] = useState<number | null>(null);

  const [items, setItems] = useState<InventoryItem[]>([]);
  const [masters, setMasters] = useState<MasterProduct[]>([]);
  const [itemsTruncated, setItemsTruncated] = useState(false);
  const [mastersTruncated, setMastersTruncated] = useState(false);
  const [baseStatus, setBaseStatus] = useState<"loading" | "ready" | "failed">("loading"); // daftar organisasi dan katalog
  const [listStatus, setListStatus] = useState<"loading" | "ready" | "failed">("loading");
  // Organisasi yang sedang ditampilkan: jawaban lama yang datang terlambat diabaikan.
  const shownOrgId = useRef<number | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(""); // pesan berhasil di halaman

  // panel "Tambah produk ke organisasi": isian disimpan di sini, jadi tetap ada walau panel ditutup
  const [panelOpen, setPanelOpen] = useState(false);
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [selectedMasterId, setSelectedMasterId] = useState<number | "">("");
  const [assignActive, setAssignActive] = useState(true);

  async function loadBase() {
    try {
      const [orgRows, masterRes] = await Promise.all([getOrganizations(), getMasterProducts()]);
      setOrgs(orgRows);
      if (orgRows.length > 0) setOrgId(orgRows[0].id);
      setMasters(masterRes?.data ?? []);
      setMastersTruncated(Boolean(masterRes?.truncated));
      setBaseStatus("ready");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat data.");
      setBaseStatus("failed");
    }
  }

  useEffect(() => {
    loadBase();
  }, []);

  function retryBase() {
    setError("");
    setBaseStatus("loading");
    loadBase();
  }

  const selectedOrg = useMemo(() => orgs.find((o) => o.id === orgId) ?? null, [orgs, orgId]);

  async function loadItems(id: number) {
    const json = await getInventoryItemsByOrg(id);
    if (shownOrgId.current !== id) return;
    setItems(json.data ?? []);
    setItemsTruncated(Boolean(json.truncated));
    setListStatus("ready");
  }

  useEffect(() => {
    if (!orgId) return;
    shownOrgId.current = orgId;
    setItems([]);
    setItemsTruncated(false);
    setListStatus("loading");
    setError("");
    setNotice("");
    loadItems(orgId).catch((e: unknown) => {
      if (shownOrgId.current !== orgId) return;
      setError(e instanceof Error ? e.message : "Gagal memuat produk organisasi.");
      setListStatus("failed");
    });
  }, [orgId]);

  async function reloadAfterChange() {
    if (!orgId) return;
    try {
      await loadItems(orgId);
    } catch (e) {
      if (shownOrgId.current === orgId) setError(e instanceof Error ? e.message : "Gagal memuat ulang produk organisasi.");
    }
  }

  function openPanel() {
    setFormError("");
    setNotice("");
    setPanelOpen(true);
  }

  // Selama menyimpan panel tetap terbuka, supaya pesan galatnya tidak luput.
  function closePanel() {
    if (!submitting) setPanelOpen(false);
  }

  async function onAssign() {
    if (!orgId) return;
    if (!selectedMasterId) return setFormError("Pilih produk dulu.");
    setSubmitting(true);
    setFormError("");

    try {
      await createInventoryItem(orgId, {
        master_product_id: Number(selectedMasterId),
        is_active: assignActive,
      });
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Gagal menambahkan produk.");
      return;
    } finally {
      setSubmitting(false);
    }

    // Sudah tersimpan: tutup panel dulu, supaya gagal memuat daftar tidak mengundang simpan dua kali.
    setPanelOpen(false);
    setError("");
    setNotice(`${masters.find((m) => m.id === selectedMasterId)?.name ?? "Produk"} berhasil ditambahkan ke ${selectedOrg?.name}.`);
    setSelectedMasterId("");
    setAssignActive(true);
    await reloadAfterChange();
  }

  async function onDelete(it: InventoryItem) {
    if (!window.confirm(`Hapus ${it.name} dari ${selectedOrg?.name}? Tindakan ini tidak bisa dibatalkan. Produk yang masih dipakai tiket tidak bisa dihapus.`)) return;
    setError("");
    setNotice("");
    try {
      await deleteInventoryItem(it.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menghapus produk.");
      return;
    }
    await reloadAfterChange();
  }

  const needsOrg = baseStatus === "ready" && !orgId;

  return (
    <>
      <div className="space-y-6">
        <PageHead
          title="Produk organisasi"
          subtitle="Produk yang dipakai tiap organisasi."
          action={
            <div className="flex flex-col gap-1.5 sm:items-end">
              <button
                type="button"
                className={adminPrimaryBtn}
                onClick={openPanel}
                disabled={!orgId}
                aria-describedby={needsOrg ? "org-product-add-hint" : undefined}
              >
                Tambah produk ke organisasi
              </button>
              {needsOrg ? (
                <p id="org-product-add-hint" className="text-sm text-[var(--k-muted)]">
                  Pilih organisasi dulu.
                </p>
              ) : null}
            </div>
          }
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard
            icon={<Package className="size-5" />}
            tone="teal"
            value={listStatus === "ready" ? items.length : "–"}
            label="Produk di organisasi ini"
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
            <Field label="Organisasi" htmlFor="org-products-org">
              <select
                id="org-products-org"
                className={adminInput}
                value={orgId ?? ""}
                onChange={(e) => setOrgId(Number(e.target.value))}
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
          {baseStatus === "failed" ? (
            <div className="flex flex-col items-center gap-3 border-b border-[var(--k-line)] py-8 text-center text-sm text-[var(--k-muted)]">
              <p>Daftar produk belum bisa ditampilkan.</p>
              <button type="button" className={adminGhostBtn} onClick={retryBase}>
                Muat ulang
              </button>
            </div>
          ) : items.length === 0 ? (
            <p className="border-b border-[var(--k-line)] py-8 text-center text-sm text-[var(--k-muted)]">
              {listStatus === "failed"
                ? "Daftar produk belum bisa ditampilkan."
                : needsOrg
                ? "Belum ada organisasi. Tambah dulu di halaman Organisasi."
                : listStatus === "loading"
                ? "Memuat…"
                : "Belum ada produk di organisasi ini. Tambah produk pertama."}
            </p>
          ) : (
            <ul>
              {items.map((it) => (
                <li
                  key={it.id}
                  className="flex flex-col gap-3 border-b border-[var(--k-line)] py-4 sm:flex-row sm:items-center sm:gap-5"
                >
                  <div className="min-w-0 sm:flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="min-w-0 break-words text-[15px] font-bold text-[var(--k-ink)]">{it.name}</span>
                      <span
                        className={cn(
                          "inline-block rounded-full px-3 py-1 text-[13px] font-bold",
                          it.is_active ? "bg-[var(--k-petrol-2)] text-[var(--k-petrol)]" : "bg-slate-100 text-slate-700"
                        )}
                      >
                        {it.is_active ? "Aktif" : "Nonaktif"}
                      </span>
                    </div>
                    {it.product_type ? (
                      <p className="mt-1 text-sm text-[var(--k-muted)]">{`Jenis: ${it.product_type}`}</p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={cn(adminGhostBtn, "border-[var(--k-line)] text-[var(--k-signal)] hover:bg-red-50")}
                      aria-label={`Hapus ${it.name}`}
                      onClick={() => onDelete(it)}
                    >
                      Hapus
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {itemsTruncated ? <TruncatedNote shown={items.length} /> : null}
        </div>
      </div>

      <SlideOver
        open={panelOpen}
        title="Tambah produk ke organisasi"
        onClose={closePanel}
        footer={
          <>
            {formError ? (
              <p role="alert" className="w-full rounded-[10px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {formError}
              </p>
            ) : null}
            <button type="button" className={adminGhostBtn} onClick={closePanel} disabled={submitting}>
              Batal
            </button>
            <button
              type="button"
              className={adminPrimaryBtn}
              onClick={onAssign}
              disabled={submitting || !orgId || !selectedMasterId}
            >
              {submitting ? "Menyimpan…" : "Simpan"}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-[var(--k-muted)]">
            Untuk organisasi <b className="text-[var(--k-ink)]">{selectedOrg?.name}</b>
          </p>
          <Field label="Produk" htmlFor="org-product-master">
            <select
              id="org-product-master"
              className={adminInput}
              value={selectedMasterId}
              onChange={(e) => setSelectedMasterId(e.target.value ? Number(e.target.value) : "")}
            >
              <option value="">Pilih produk</option>
              {masters
                .filter((m) => m.is_active)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
            </select>
            {mastersTruncated ? <TruncatedNote shown={masters.length} /> : null}
          </Field>
          <label className="flex min-h-11 items-center gap-2 text-sm text-[var(--k-ink)]">
            <input
              type="checkbox"
              className="size-4 accent-[var(--k-petrol)]"
              checked={assignActive}
              onChange={(e) => setAssignActive(e.target.checked)}
            />
            Aktif
          </label>
        </div>
      </SlideOver>
    </>
  );
}
