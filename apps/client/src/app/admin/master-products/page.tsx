"use client";

import { LIST_SURFACE } from "@/lib/surface";
import { useEffect, useState } from "react";
import { Boxes } from "lucide-react";
import {
  getMasterProducts,
  createMasterProduct,
  updateMasterProduct,
  deleteMasterProduct,
  type MasterProduct,
} from "@/lib/inventory-items";
import { getTeamGroups, type TeamGroup } from "@/lib/organization-teams";
import { PageHead, StatCard, Field, TruncatedNote, adminInput, adminPrimaryBtn, adminGhostBtn } from "@/components/admin/ui";
import { SlideOver } from "@/components/admin/SlideOver";
import { cn } from "@/lib/utils";

export default function MasterProductsPage() {
  const [masters, setMasters] = useState<MasterProduct[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [listStatus, setListStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(""); // pesan berhasil di halaman

  // panel "Tambah produk": isian disimpan di sini, jadi tetap ada walau panel ditutup
  const [panelOpen, setPanelOpen] = useState(false);
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [name, setName] = useState("");

  // Tim penanggung jawab tiap produk
  const [teams, setTeams] = useState<TeamGroup[]>([]);
  const [savingTeamId, setSavingTeamId] = useState<number | null>(null);

  async function load() {
    const res = await getMasterProducts();
    setMasters(res?.data ?? []);
    setTruncated(Boolean(res?.truncated));
    setListStatus("ready");
  }

  async function reloadAfterChange() {
    try {
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat ulang daftar produk.");
    }
  }

  async function loadTeams() {
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("kosalla_token") : null;
      const list = await getTeamGroups(token);
      setTeams(list.filter((t) => t.is_active));
    } catch (e) {
      console.error("Gagal memuat tim", e instanceof Error ? e.message : e);
    }
  }

  /** Simpan satu perubahan di baris, lalu muat ulang daftarnya. */
  async function saveRow(mp: MasterProduct, patch: Parameters<typeof updateMasterProduct>[1], failMessage: string) {
    setError("");
    setNotice("");
    try {
      await updateMasterProduct(mp.id, patch);
    } catch (e) {
      setError(e instanceof Error ? e.message : failMessage);
      return;
    }
    await reloadAfterChange();
  }

  async function onChangeTeamPic(mp: MasterProduct, value: string) {
    setSavingTeamId(mp.id);
    await saveRow(mp, { team_group_id: value ? Number(value) : null }, "Gagal menyimpan tim penanggung jawab.");
    setSavingTeamId(null);
  }

  useEffect(() => {
    load().catch((e: unknown) => {
      setError(e instanceof Error ? e.message : "Gagal memuat daftar produk.");
      setListStatus("failed");
    });
    loadTeams();
  }, []);

  function openPanel() {
    setFormError("");
    setNotice("");
    setPanelOpen(true);
  }

  // Selama menyimpan panel tetap terbuka, supaya pesan galatnya tidak luput.
  function closePanel() {
    if (!submitting) setPanelOpen(false);
  }

  async function onCreate() {
    setSubmitting(true);
    setFormError("");
    try {
      await createMasterProduct({ name, product_type: "software", is_active: true });
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Gagal menambahkan produk.");
      return;
    } finally {
      setSubmitting(false);
    }

    // Sudah tersimpan: tutup panel dulu, supaya gagal memuat daftar tidak mengundang simpan dua kali.
    setPanelOpen(false);
    setError("");
    setNotice(`${name.trim()} berhasil ditambahkan.`);
    setName("");
    await reloadAfterChange();
  }

  async function onDelete(mp: MasterProduct) {
    if (
      !window.confirm(
        `Hapus ${mp.name}? Tindakan ini tidak bisa dibatalkan. Dokumen AI dan penugasan peninjau artikel untuk produk ini ikut terhapus. Produk ini di daftar organisasi tetap ada, tetapi tiketnya tidak lagi diarahkan ke tim penanggung jawabnya. Produk yang masih dipakai artikel atau pengumuman tidak bisa dihapus.`
      )
    )
      return;
    setError("");
    setNotice("");
    try {
      await deleteMasterProduct(mp.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menghapus produk.");
      return;
    }
    await reloadAfterChange();
  }

  return (
    <>
      <div className="space-y-6">
        <PageHead
          title="Katalog produk"
          subtitle="Daftar produk yang bisa dipakai semua organisasi."
          action={
            <button type="button" className={adminPrimaryBtn} onClick={openPanel}>
              Tambah produk
            </button>
          }
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard
            icon={<Boxes className="size-5" />}
            tone="teal"
            value={listStatus === "ready" ? masters.length : "–"}
            label="Produk di katalog"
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
          {masters.length === 0 ? (
            <p className="border-b border-[var(--k-line)] py-8 text-center text-sm text-[var(--k-muted)]">
              {listStatus === "failed"
                ? "Daftar produk belum bisa ditampilkan."
                : listStatus === "loading"
                ? "Memuat…"
                : "Belum ada produk. Tambah produk pertama."}
            </p>
          ) : (
            <ul>
              {masters.map((mp) => (
                <li
                  key={mp.id}
                  className="flex flex-col gap-3 border-b border-[var(--k-line)] py-4 xl:flex-row xl:items-end xl:gap-5"
                >
                  <div className="min-w-0 xl:flex-1 xl:self-center">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="min-w-0 break-words text-[15px] font-bold text-[var(--k-ink)]">{mp.name}</span>
                      <span
                        className={cn(
                          "inline-block rounded-full px-3 py-1 text-[13px] font-bold",
                          mp.is_active ? "bg-[var(--k-petrol-2)] text-[var(--k-petrol)]" : "bg-slate-100 text-slate-700"
                        )}
                      >
                        {mp.is_active ? "Aktif" : "Nonaktif"}
                      </span>
                    </div>
                    {mp.product_type ? (
                      <p className="mt-1 text-sm text-[var(--k-muted)]">{`Jenis: ${mp.product_type}`}</p>
                    ) : null}
                  </div>
                  <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
                    <div className="w-full sm:w-64">
                      <label htmlFor={`product-team-${mp.id}`} className="mb-1.5 block text-sm text-[var(--k-muted)]">
                        Tim penanggung jawab
                      </label>
                      <select
                        id={`product-team-${mp.id}`}
                        aria-label={`Tim penanggung jawab ${mp.name}`}
                        className={adminInput}
                        value={mp.team_group_id ?? ""}
                        disabled={savingTeamId === mp.id}
                        onChange={(e) => onChangeTeamPic(mp, e.target.value)}
                      >
                        <option value="">Belum dipilih</option>
                        {teams.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    {/* Produk milik Viriya: muncul di pilihan formulir Tiket Internal ke tim tujuan (RND). */}
                    <label className="flex min-h-11 items-center gap-2 text-sm text-[var(--k-ink)]">
                      <input
                        type="checkbox"
                        className="size-4 accent-[var(--k-petrol)]"
                        checked={Boolean(mp.is_internal_product)}
                        onChange={(e) =>
                          saveRow(mp, { is_internal_product: e.target.checked }, "Gagal menyimpan penanda produk internal.")
                        }
                      />
                      Produk internal Viriya
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className={adminGhostBtn}
                        aria-label={`${mp.is_active ? "Nonaktifkan" : "Aktifkan"} ${mp.name}`}
                        onClick={() => saveRow(mp, { is_active: !mp.is_active }, "Gagal mengubah status produk.")}
                      >
                        {mp.is_active ? "Nonaktifkan" : "Aktifkan"}
                      </button>
                      <button
                        type="button"
                        className={cn(adminGhostBtn, "border-[var(--k-line)] text-[var(--k-signal)] hover:bg-red-50")}
                        aria-label={`Hapus ${mp.name}`}
                        onClick={() => onDelete(mp)}
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {truncated ? <TruncatedNote shown={masters.length} /> : null}
        </div>
      </div>

      <SlideOver
        open={panelOpen}
        title="Tambah produk"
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
            <button type="button" className={adminPrimaryBtn} onClick={onCreate} disabled={submitting || !name.trim()}>
              {submitting ? "Menyimpan…" : "Simpan"}
            </button>
          </>
        }
      >
        <Field label="Nama produk" htmlFor="product-name">
          <input
            id="product-name"
            className={adminInput}
            placeholder="mis. Oracle Database"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
      </SlideOver>
    </>
  );
}
