"use client";

import { LIST_SURFACE } from "@/lib/surface";
import { useEffect, useMemo, useRef, useState } from "react";
import { UsersRound, CircleCheck, CircleSlash } from "lucide-react";
import { PageHead, StatCard, Field, adminInput, adminPrimaryBtn, adminGhostBtn } from "@/components/admin/ui";
import { SlideOver } from "@/components/admin/SlideOver";
import { cn } from "@/lib/utils";
import { fetchOrExplain, httpErrorMessage } from "@/lib/http-error";
import { categoryLabel } from "@/lib/ticket-labels";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

type Org = { id: number; name: string };

type TeamGroup = {
  id: number;
  organization_id?: number | null;
  name: string;
  code: string;
  handles_category?: string | null;
  is_active: boolean;
  is_internal_target?: boolean;
  organization?: { id: number; name: string } | null;
};

function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("kosalla_token");
}

async function apiFetch(path: string, init: RequestInit = {}) {
  const token = getToken();
  const url = `${API_URL}${path}`;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (init.body) headers["Content-Type"] = "application/json";
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetchOrExplain(url, {
    ...init,
    headers: { ...headers, ...(init.headers as Record<string, string> | undefined) },
    cache: "no-store",
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(httpErrorMessage(res.status, data));
  return data;
}

async function getOrganizations(): Promise<Org[]> {
  const json = await apiFetch("/api/admin/organizations");
  if (Array.isArray(json)) return json;
  if (Array.isArray(json?.data)) return json.data;
  return [];
}

async function getTeamGroups(orgId?: number | null): Promise<TeamGroup[]> {
  const q = orgId ? `?organization_id=${orgId}` : "";
  const json = await apiFetch(`/api/admin/team-groups${q}`);
  if (Array.isArray(json)) return json;
  if (Array.isArray(json?.data)) return json.data;
  return [];
}

async function createTeamGroup(payload: {
  organization_id: number | null;
  name: string;
  code: string;
  handles_category: string | null;
  is_active: boolean;
}) {
  return apiFetch("/api/admin/team-groups", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

async function deleteTeamGroup(id: number) {
  return apiFetch(`/api/admin/team-groups/${id}`, { method: "DELETE" });
}

const badgeCls = "inline-block rounded-full px-3 py-1 text-[13px] font-bold";
const activeCls = (on: boolean) => (on ? "bg-[var(--k-petrol-2)] text-[var(--k-petrol)]" : "bg-slate-100 text-slate-700");

export default function TeamGroupsPage() {
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [selectedOrgId, setSelectedOrgId] = useState<number | null>(null);
  const [loadingOrgs, setLoadingOrgs] = useState(true);

  const [items, setItems] = useState<TeamGroup[]>([]);
  const [listStatus, setListStatus] = useState<"loading" | "ready" | "failed">("loading");
  // Organisasi yang sedang ditampilkan: jawaban lama yang datang terlambat diabaikan.
  const shownOrgId = useRef<number | null>(null);

  const [error, setError] = useState("");
  const [notice, setNotice] = useState(""); // pesan berhasil di halaman

  // panel "Tambah grup tim": isian disimpan di sini, jadi tetap ada walau panel ditutup
  const [panelOpen, setPanelOpen] = useState(false);
  const [formError, setFormError] = useState("");
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [handlesCategory, setHandlesCategory] = useState("");
  const [active, setActive] = useState(true);

  const selectedOrg = useMemo(
    () => orgs.find((o) => o.id === selectedOrgId) ?? null,
    [orgs, selectedOrgId]
  );

  async function loadTeamGroups(orgId: number | null) {
    const list = await getTeamGroups(orgId);
    if (shownOrgId.current !== orgId) return;
    setItems(list);
    setListStatus("ready");
  }

  useEffect(() => {
    (async () => {
      try {
        const list = await getOrganizations();
        setOrgs(list);
        if (list.length > 0) setSelectedOrgId(list[0].id);
        else setListStatus("ready");
      } catch (e) {
        setError(e instanceof Error ? e.message : "Gagal memuat data.");
        setListStatus("failed");
      } finally {
        setLoadingOrgs(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!selectedOrgId) return;
    shownOrgId.current = selectedOrgId;
    setItems([]);
    setListStatus("loading");
    setError("");
    setNotice("");
    loadTeamGroups(selectedOrgId).catch((e: unknown) => {
      if (shownOrgId.current !== selectedOrgId) return;
      setError(e instanceof Error ? e.message : "Gagal memuat daftar grup tim.");
      setListStatus("failed");
    });
  }, [selectedOrgId]);

  async function reloadAfterChange() {
    try {
      await loadTeamGroups(selectedOrgId);
    } catch (e) {
      if (shownOrgId.current === selectedOrgId) setError(e instanceof Error ? e.message : "Gagal memuat ulang daftar grup tim.");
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
    if (!name.trim()) return setFormError("Nama grup tim wajib diisi.");
    if (!code.trim()) return setFormError("Kode wajib diisi.");

    try {
      setCreating(true);
      await createTeamGroup({
        organization_id: selectedOrgId,
        name: name.trim(),
        code: code.trim(),
        handles_category: handlesCategory.trim() || null,
        is_active: active,
      });
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Gagal menambahkan grup tim.");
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
    setHandlesCategory("");
    setActive(true);
    await reloadAfterChange();
  }

  // Tim tujuan Tiket Internal (mis. RND): hanya satu; server melepas tim lain.
  async function onToggleInternalTarget(tg: TeamGroup, checked: boolean) {
    setError("");
    setNotice("");
    try {
      await apiFetch(`/api/admin/team-groups/${tg.id}`, {
        method: "PUT",
        body: JSON.stringify({ is_internal_target: checked }),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan tim tujuan tiket internal.");
      return;
    }
    await reloadAfterChange();
  }

  async function onDelete(tg: TeamGroup) {
    if (
      !window.confirm(
        `Hapus ${tg.name}? Tindakan ini tidak bisa dibatalkan. Semua anggota dan organisasi terlepas dari grup tim ini, ` +
          "tiketnya tidak lagi punya grup tim, dan tiket baru untuk produk yang ditanganinya tidak lagi mendapat PIC otomatis."
      )
    )
      return;
    setError("");
    setNotice("");
    try {
      await deleteTeamGroup(tg.id);
      setItems((prev) => prev.filter((x) => x.id !== tg.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menghapus grup tim.");
    }
  }

  const count = (n: number) => (listStatus === "ready" ? n : "–");

  return (
    <>
      <div className="space-y-6">
        <PageHead
          title="Grup tim"
          subtitle="Divisi dan kategori tiket yang ditanganinya."
          action={
            <button type="button" className={adminPrimaryBtn} onClick={openPanel} disabled={loadingOrgs}>
              Tambah grup tim
            </button>
          }
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard icon={<UsersRound className="size-5" />} tone="teal" value={count(items.length)} label="Total grup tim" />
          <StatCard
            icon={<CircleCheck className="size-5" />}
            tone="emerald"
            value={count(items.filter((t) => t.is_active).length)}
            label="Aktif"
          />
          <StatCard
            icon={<CircleSlash className="size-5" />}
            tone="slate"
            value={count(items.filter((t) => !t.is_active).length)}
            label="Nonaktif"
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
            <Field label="Organisasi" htmlFor="team-groups-org">
              <select
                id="team-groups-org"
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
          {items.length === 0 ? (
            <p className="border-b border-[var(--k-line)] py-8 text-center text-sm text-[var(--k-muted)]">
              {listStatus === "failed"
                ? "Daftar grup tim belum bisa ditampilkan."
                : listStatus === "loading"
                ? "Memuat…"
                : orgs.length === 0
                ? "Belum ada organisasi. Tambah dulu di halaman Organisasi."
                : "Belum ada grup tim. Tambah grup tim pertama."}
            </p>
          ) : (
            <ul>
              {items.map((tg) => (
                <li key={tg.id} className="border-b border-[var(--k-line)] py-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
                    <div className="min-w-0 sm:flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="min-w-0 break-words text-[15px] font-bold text-[var(--k-ink)]">{tg.name}</span>
                        <span className={cn(badgeCls, "border border-[var(--k-line)] bg-white text-[var(--k-ink)]")}>{tg.code}</span>
                        <span className={cn(badgeCls, activeCls(tg.is_active))}>{tg.is_active ? "Aktif" : "Nonaktif"}</span>
                      </div>
                      <p className="mt-1 break-words text-sm text-[var(--k-muted)]">
                        {tg.handles_category ? `Menangani kategori ${categoryLabel(tg.handles_category)}` : "Tanpa kategori tiket"}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 sm:gap-4">
                      <label className="flex min-h-11 items-center gap-2 text-sm text-[var(--k-ink)]">
                        <input
                          type="checkbox"
                          className="size-4 accent-[var(--k-petrol)]"
                          checked={Boolean(tg.is_internal_target)}
                          onChange={(e) => onToggleInternalTarget(tg, e.target.checked)}
                        />
                        Tim tujuan tiket internal
                      </label>
                      <button
                        type="button"
                        className={cn(adminGhostBtn, "border-[var(--k-line)] text-[var(--k-signal)] hover:bg-red-50")}
                        aria-label={`Hapus ${tg.name}`}
                        onClick={() => onDelete(tg)}
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <SlideOver
        open={panelOpen}
        title="Tambah grup tim"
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
            {selectedOrg ? (
              <>
                Untuk organisasi <b className="text-[var(--k-ink)]">{selectedOrg.name}</b>
              </>
            ) : (
              "Belum ada organisasi yang dipilih, jadi grup tim ini disimpan tanpa organisasi."
            )}
          </p>
          <Field label="Nama grup tim" required htmlFor="team-group-name">
            <input
              id="team-group-name"
              className={adminInput}
              placeholder="mis. Tim Aplikasi"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={creating}
            />
          </Field>
          <Field label="Kode" required htmlFor="team-group-code">
            <input
              id="team-group-code"
              className={adminInput}
              placeholder="mis. tim-aplikasi"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              disabled={creating}
            />
          </Field>
          <div>
            <Field label="Kategori tiket yang ditangani" htmlFor="team-group-category">
              <input
                id="team-group-category"
                className={adminInput}
                placeholder="mis. Bug"
                value={handlesCategory}
                onChange={(e) => setHandlesCategory(e.target.value)}
                disabled={creating}
              />
            </Field>
            <p className="mt-1.5 text-sm text-[var(--k-muted)]">Keterangan untuk grup tim ini. Boleh dikosongkan.</p>
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm text-[var(--k-ink)]">
            <input
              type="checkbox"
              className="size-4 accent-[var(--k-petrol)]"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              disabled={creating}
            />
            Aktif
          </label>
        </div>
      </SlideOver>
    </>
  );
}
