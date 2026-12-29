"use client";

import { LIST_SURFACE } from "@/lib/surface";
import { useEffect, useMemo, useRef, useState } from "react";
import { PageHead, Field, adminInput, adminPrimaryBtn, adminGhostBtn } from "@/components/admin/ui";
import { SlideOver } from "@/components/admin/SlideOver";
import { cn } from "@/lib/utils";
import {
  getOrganizations,
  getTeamGroups,
  getOrgTeams,
  attachTeam,
  detachTeam,
  type Organization,
  type TeamGroup,
} from "@/lib/organization-teams";

function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("kosalla_token");
}

const badgeCls = "inline-block rounded-full px-3 py-1 text-[13px] font-bold";
const activeCls = (on: boolean) => (on ? "bg-[var(--k-petrol-2)] text-[var(--k-petrol)]" : "bg-slate-100 text-slate-700");

export default function OrganizationTeamsPage() {
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [selectedOrgId, setSelectedOrgId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true); // daftar organisasi

  const [attachedTeams, setAttachedTeams] = useState<TeamGroup[]>([]);
  const [listStatus, setListStatus] = useState<"loading" | "ready" | "failed">("loading");
  // Organisasi yang sedang ditampilkan: jawaban lama yang datang terlambat diabaikan.
  const shownOrgId = useRef<number | null>(null);

  const [teamGroups, setTeamGroups] = useState<TeamGroup[]>([]);
  const [teamGroupsStatus, setTeamGroupsStatus] = useState<"loading" | "ready" | "failed">("loading");

  const [error, setError] = useState("");
  const [notice, setNotice] = useState(""); // pesan berhasil di halaman

  // panel "Hubungkan tim": pilihan disimpan di sini, jadi tetap ada walau panel ditutup
  const [panelOpen, setPanelOpen] = useState(false);
  const [formError, setFormError] = useState("");
  const [attaching, setAttaching] = useState(false);
  const [selectedTeamId, setSelectedTeamId] = useState<number | null>(null);

  const selectedOrg = useMemo(
    () => orgs.find((o) => o.id === selectedOrgId) ?? null,
    [orgs, selectedOrgId]
  );

  async function loadTeams(orgId: number) {
    const list = await getOrgTeams(getToken(), orgId);
    if (shownOrgId.current !== orgId) return;
    setAttachedTeams(list);
    setListStatus("ready");
  }

  useEffect(() => {
    (async () => {
      try {
        const list = await getOrganizations(getToken());
        setOrgs(list);
        if (list.length > 0) setSelectedOrgId(list[0].id);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Gagal memuat data.");
        setListStatus("failed");
      } finally {
        setLoading(false);
      }
    })();

    // Hanya untuk panel: bila gagal, tim yang sudah terhubung tetap bisa dilihat.
    (async () => {
      try {
        const list = await getTeamGroups(getToken());
        setTeamGroups(list);
        setSelectedTeamId(list[0]?.id ?? null);
        setTeamGroupsStatus("ready");
      } catch {
        setTeamGroupsStatus("failed");
      }
    })();
  }, []);

  useEffect(() => {
    if (!selectedOrgId) return;
    shownOrgId.current = selectedOrgId;
    setAttachedTeams([]);
    setListStatus("loading");
    setError("");
    setNotice("");
    loadTeams(selectedOrgId).catch((e: unknown) => {
      if (shownOrgId.current !== selectedOrgId) return;
      setError(e instanceof Error ? e.message : "Gagal memuat daftar tim.");
      setListStatus("failed");
    });
  }, [selectedOrgId]);

  async function reloadAfterChange() {
    if (!selectedOrgId) return;
    try {
      await loadTeams(selectedOrgId);
    } catch (e) {
      if (shownOrgId.current === selectedOrgId) setError(e instanceof Error ? e.message : "Gagal memuat ulang daftar tim.");
    }
  }

  function openPanel() {
    setFormError("");
    setNotice("");
    setPanelOpen(true);
  }

  // Selama menyimpan panel tetap terbuka, supaya pesan galatnya tidak luput.
  function closePanel() {
    if (!attaching) setPanelOpen(false);
  }

  async function onAttach() {
    setFormError("");
    if (!selectedOrgId) return setFormError("Pilih organisasi dulu.");
    if (!selectedTeamId) return setFormError("Pilih grup tim dulu.");
    if (attachedTeams.some((t) => t.id === selectedTeamId)) return setFormError("Tim sudah terdaftar di organisasi ini.");

    try {
      setAttaching(true);
      await attachTeam(getToken(), selectedOrgId, selectedTeamId);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Gagal menghubungkan tim.");
      return;
    } finally {
      setAttaching(false);
    }

    // Sudah tersimpan: tutup panel dulu, supaya gagal memuat daftar tidak mengundang simpan dua kali.
    setPanelOpen(false);
    setError("");
    setNotice(`${teamGroups.find((t) => t.id === selectedTeamId)?.name ?? "Tim"} terhubung dengan ${selectedOrg?.name}.`);
    setSelectedTeamId(teamGroups[0]?.id ?? null);
    await reloadAfterChange();
  }

  async function onDetach(t: TeamGroup) {
    if (!selectedOrgId) return;
    if (
      !window.confirm(
        `Lepas ${t.name} dari ${selectedOrg?.name}? Tiket yang sudah ada tidak dipindahkan, tetapi anggota yang hanya terhubung lewat tim ini ` +
          "tidak bisa lagi membuka tiket organisasi ini. Tiket baru tidak lagi diarahkan ke tim ini lewat produknya."
      )
    )
      return;
    setError("");
    setNotice("");
    try {
      await detachTeam(getToken(), selectedOrgId, t.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal melepas tim.");
      return;
    }
    await reloadAfterChange();
  }

  const needsOrg = !loading && !selectedOrgId;

  return (
    <>
      <div className="space-y-6">
        <PageHead
          title="Tim organisasi"
          subtitle="Tim yang menangani tiket tiap organisasi."
          action={
            <div className="flex flex-col gap-1.5 sm:items-end">
              <button
                type="button"
                className={adminPrimaryBtn}
                onClick={openPanel}
                disabled={!selectedOrgId}
                aria-describedby={needsOrg ? "org-team-add-hint" : undefined}
              >
                Hubungkan tim
              </button>
              {needsOrg ? (
                <p id="org-team-add-hint" className="text-sm text-[var(--k-muted)]">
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
            <Field label="Organisasi" htmlFor="org-teams-org">
              <select
                id="org-teams-org"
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
          {attachedTeams.length === 0 ? (
            <p className="border-b border-[var(--k-line)] py-8 text-center text-sm text-[var(--k-muted)]">
              {listStatus === "failed"
                ? "Daftar tim belum bisa ditampilkan."
                : needsOrg
                ? "Belum ada organisasi. Tambah dulu di halaman Organisasi."
                : listStatus === "loading"
                ? "Memuat…"
                : "Belum ada tim untuk organisasi ini. Hubungkan tim pertama."}
            </p>
          ) : (
            <ul>
              {attachedTeams.map((t) => (
                <li key={t.id} className="border-b border-[var(--k-line)] py-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
                    <div className="min-w-0 sm:flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="min-w-0 break-words text-[15px] font-bold text-[var(--k-ink)]">{t.name}</span>
                        <span className={cn(badgeCls, "border border-[var(--k-line)] bg-white text-[var(--k-ink)]")}>{t.code}</span>
                        <span className={cn(badgeCls, activeCls(t.is_active))}>{t.is_active ? "Aktif" : "Nonaktif"}</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 sm:gap-4">
                      <button
                        type="button"
                        className={cn(adminGhostBtn, "border-[var(--k-line)] text-[var(--k-signal)] hover:bg-red-50")}
                        aria-label={`Lepas ${t.name}`}
                        onClick={() => onDetach(t)}
                      >
                        Lepas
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
        title="Hubungkan tim"
        onClose={closePanel}
        footer={
          <>
            {formError ? (
              <p role="alert" className="w-full rounded-[10px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {formError}
              </p>
            ) : null}
            <button type="button" className={adminGhostBtn} onClick={closePanel} disabled={attaching}>
              Batal
            </button>
            <button type="button" className={adminPrimaryBtn} onClick={onAttach} disabled={attaching || !selectedTeamId}>
              {attaching ? "Menyimpan…" : "Simpan"}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-[var(--k-muted)]">
            Untuk organisasi <b className="text-[var(--k-ink)]">{selectedOrg?.name}</b>
          </p>
          {teamGroups.length === 0 ? (
            <p className="text-sm text-[var(--k-muted)]">
              {teamGroupsStatus === "failed"
                ? "Daftar grup tim belum bisa dimuat. Muat ulang halaman ini untuk menghubungkan tim."
                : teamGroupsStatus === "loading"
                ? "Memuat…"
                : "Belum ada grup tim. Tambah dulu di halaman Grup tim."}
            </p>
          ) : (
            <Field label="Grup tim" htmlFor="org-team-group">
              <select
                id="org-team-group"
                className={adminInput}
                value={selectedTeamId ?? ""}
                onChange={(e) => setSelectedTeamId(Number(e.target.value))}
                disabled={attaching}
              >
                {teamGroups.map((tg) => (
                  <option key={tg.id} value={tg.id}>
                    {`${tg.name} (${tg.code})`}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>
      </SlideOver>
    </>
  );
}
