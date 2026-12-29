"use client";

import { LIST_SURFACE } from "@/lib/surface";
import { useEffect, useMemo, useRef, useState } from "react";
import { UsersRound, Crown, ShieldCheck } from "lucide-react";
import { PageHead, StatCard, Field, adminInput, adminPrimaryBtn, adminGhostBtn } from "@/components/admin/ui";
import { SlideOver } from "@/components/admin/SlideOver";
import { cn } from "@/lib/utils";
import { fetchOrExplain, httpErrorMessage } from "@/lib/http-error";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

// ─── Local Types ──────────────────────────────────────────────────────────────

type TeamGroup = {
  id: number;
  name: string;
  code: string;
  is_active: boolean;
};

type UserLite = {
  id: number;
  name: string;
  email: string;
  master_role_id?: number | null;
  organization_id?: number | null;
};

type TeamMemberRole = "engineer-staff" | "engineer-manager" | "team-lead";

type Member = {
  id: number;
  name: string;
  email: string;
  master_role_id?: number | null;
  organization_id?: number | null;
  role: TeamMemberRole;
  is_active: boolean;
};

// ─── Constants ────────────────────────────────────────────────────────────────

/** Nilai yang dikirim ke API tetap engineer-staff/engineer-manager/team-lead; hanya labelnya yang Indonesia. */
const ROLES: Record<TeamMemberRole, { label: string; cls: string }> = {
  "engineer-staff": { label: "Staf engineer", cls: "bg-slate-100 text-slate-700" },
  "engineer-manager": { label: "Manajer engineer", cls: "bg-amber-100 text-amber-800" },
  "team-lead": { label: "Team Lead", cls: "bg-[var(--k-petrol-2)] text-[var(--k-petrol)]" },
};

const badgeCls = "inline-block rounded-full px-3 py-1 text-[13px] font-bold";

// ─── API Helpers ──────────────────────────────────────────────────────────────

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

function pickArray(json: unknown): unknown[] {
  if (Array.isArray(json)) return json;
  if (json && typeof json === "object") {
    const obj = json as Record<string, unknown>;
    if (Array.isArray(obj.members)) return obj.members;
    if (Array.isArray(obj.data)) return obj.data;
    if (Array.isArray(obj.users)) return obj.users;
  }
  return [];
}

async function fetchTeamGroups(): Promise<TeamGroup[]> {
  const json = await apiFetch("/api/admin/team-groups");
  return pickArray(json) as TeamGroup[];
}

async function fetchUsers(): Promise<UserLite[]> {
  const json = await apiFetch("/api/admin/users/all");
  const all = pickArray(json) as UserLite[];
  // Hanya staf internal vendor (superadmin=1 / viriyastaff=2) yang boleh jadi
  // anggota team — selaras dengan guard backend & keamanan multi-tenant.
  return all.filter((u) => {
    const r = Number(u.master_role_id);
    return r === 1 || r === 2;
  });
}

async function fetchMembers(teamGroupId: number): Promise<Member[]> {
  const json = await apiFetch(`/api/admin/team-groups/${teamGroupId}/members`);
  return pickArray(json) as Member[];
}

async function apiAddMember(teamGroupId: number, userId: number, role: TeamMemberRole) {
  return apiFetch(`/api/admin/team-groups/${teamGroupId}/members`, {
    method: "POST",
    body: JSON.stringify({ user_id: userId, role }),
  });
}

async function apiRemoveMember(teamGroupId: number, userId: number) {
  return apiFetch(`/api/admin/team-groups/${teamGroupId}/members/${userId}`, {
    method: "DELETE",
  });
}

// ─── Page Component ───────────────────────────────────────────────────────────

export default function TeamMembersPage() {
  const [teamGroups, setTeamGroups] = useState<TeamGroup[]>([]);
  const [selectedTeamGroupId, setSelectedTeamGroupId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true); // daftar grup tim

  const [members, setMembers] = useState<Member[]>([]);
  const [listStatus, setListStatus] = useState<"loading" | "ready" | "failed">("loading");
  // Grup tim yang sedang ditampilkan: jawaban lama yang datang terlambat diabaikan.
  const shownTeamGroupId = useRef<number | null>(null);

  const [users, setUsers] = useState<UserLite[]>([]);
  const [usersStatus, setUsersStatus] = useState<"loading" | "ready" | "failed">("loading");

  const [error, setError] = useState("");
  const [notice, setNotice] = useState(""); // pesan berhasil di halaman

  // panel "Tambah anggota": isian disimpan di sini, jadi tetap ada walau panel ditutup
  const [panelOpen, setPanelOpen] = useState(false);
  const [formError, setFormError] = useState("");
  const [adding, setAdding] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [selectedRole, setSelectedRole] = useState<TeamMemberRole>("engineer-staff");

  const selectedTeamGroup = useMemo(
    () => teamGroups.find((tg) => tg.id === selectedTeamGroupId) ?? null,
    [teamGroups, selectedTeamGroupId]
  );

  async function loadMembers(teamGroupId: number) {
    const list = await fetchMembers(teamGroupId);
    if (shownTeamGroupId.current !== teamGroupId) return;
    setMembers(list);
    setListStatus("ready");
  }

  useEffect(() => {
    (async () => {
      try {
        const list = await fetchTeamGroups();
        setTeamGroups(list);
        if (list.length > 0) setSelectedTeamGroupId(list[0].id);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Gagal memuat data.");
        setListStatus("failed");
      } finally {
        setLoading(false);
      }
    })();

    // Hanya untuk panel tambah: bila gagal, daftar anggota tetap bisa dilihat.
    (async () => {
      try {
        const list = await fetchUsers();
        setUsers(list);
        setSelectedUserId(list[0]?.id ?? null);
        setUsersStatus("ready");
      } catch {
        setUsersStatus("failed");
      }
    })();
  }, []);

  useEffect(() => {
    if (!selectedTeamGroupId) return;
    shownTeamGroupId.current = selectedTeamGroupId;
    setMembers([]);
    setListStatus("loading");
    setError("");
    setNotice("");
    loadMembers(selectedTeamGroupId).catch((e: unknown) => {
      if (shownTeamGroupId.current !== selectedTeamGroupId) return;
      setError(e instanceof Error ? e.message : "Gagal memuat daftar anggota.");
      setListStatus("failed");
    });
  }, [selectedTeamGroupId]);

  async function reloadAfterChange() {
    if (!selectedTeamGroupId) return;
    try {
      await loadMembers(selectedTeamGroupId);
    } catch (e) {
      if (shownTeamGroupId.current === selectedTeamGroupId)
        setError(e instanceof Error ? e.message : "Gagal memuat ulang daftar anggota.");
    }
  }

  function openPanel() {
    setFormError("");
    setNotice("");
    setPanelOpen(true);
  }

  // Selama menyimpan panel tetap terbuka, supaya pesan galatnya tidak luput.
  function closePanel() {
    if (!adding) setPanelOpen(false);
  }

  async function onAddMember() {
    setFormError("");
    if (!selectedTeamGroupId) return setFormError("Pilih grup tim dulu.");
    if (!selectedUserId) return setFormError("Pilih pengguna dulu.");

    try {
      setAdding(true);
      await apiAddMember(selectedTeamGroupId, selectedUserId, selectedRole);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Gagal menambahkan anggota.");
      return;
    } finally {
      setAdding(false);
    }

    // Sudah tersimpan: tutup panel dulu, supaya gagal memuat daftar tidak mengundang simpan dua kali.
    setPanelOpen(false);
    setError("");
    const userName = users.find((u) => u.id === selectedUserId)?.name ?? "Anggota";
    setNotice(`${userName} tersimpan di ${selectedTeamGroup?.name} sebagai ${ROLES[selectedRole].label}.`);
    setSelectedUserId(users[0]?.id ?? null);
    setSelectedRole("engineer-staff");
    await reloadAfterChange();
  }

  async function onRemoveMember(m: Member) {
    if (!selectedTeamGroupId) return;
    if (
      !window.confirm(
        `Keluarkan ${m.name} dari ${selectedTeamGroup?.name}? Tiket yang sedang ditanganinya tetap atas namanya, tetapi mungkin tidak bisa lagi dibukanya. ` +
          `${m.name} juga tidak lagi dipilih sebagai PIC otomatis di grup tim ini.`
      )
    )
      return;
    setError("");
    setNotice("");
    try {
      await apiRemoveMember(selectedTeamGroupId, m.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal mengeluarkan anggota.");
      return;
    }
    await reloadAfterChange();
  }

  const needsTeamGroup = !loading && !selectedTeamGroupId;
  const count = (n: number) => (listStatus === "ready" ? n : "–");

  return (
    <>
      <div className="space-y-6">
        <PageHead
          title="Anggota tim"
          subtitle="Anggota dan perannya di tiap grup tim."
          action={
            <div className="flex flex-col gap-1.5 sm:items-end">
              <button
                type="button"
                className={adminPrimaryBtn}
                onClick={openPanel}
                disabled={!selectedTeamGroupId}
                aria-describedby={needsTeamGroup ? "team-member-add-hint" : undefined}
              >
                Tambah anggota
              </button>
              {needsTeamGroup ? (
                <p id="team-member-add-hint" className="text-sm text-[var(--k-muted)]">
                  Pilih grup tim dulu.
                </p>
              ) : null}
            </div>
          }
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard icon={<UsersRound className="size-5" />} tone="teal" value={count(members.length)} label="Total anggota" />
          <StatCard
            icon={<Crown className="size-5" />}
            tone="emerald"
            value={count(members.filter((m) => m.role === "team-lead").length)}
            label="Team Lead"
          />
          <StatCard
            icon={<ShieldCheck className="size-5" />}
            tone="amber"
            value={count(members.filter((m) => m.role === "engineer-manager").length)}
            label="Manajer engineer"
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
        {teamGroups.length > 0 ? (
          <div className="sm:w-72">
            <Field label="Grup tim" htmlFor="team-members-group">
              <select
                id="team-members-group"
                className={adminInput}
                value={selectedTeamGroupId ?? ""}
                onChange={(e) => setSelectedTeamGroupId(Number(e.target.value))}
              >
                {teamGroups.map((tg) => (
                  <option key={tg.id} value={tg.id}>
                    {tg.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        ) : null}

        {/* Daftar */}
        <div className={LIST_SURFACE}>
          {members.length === 0 ? (
            <p className="border-b border-[var(--k-line)] py-8 text-center text-sm text-[var(--k-muted)]">
              {listStatus === "failed"
                ? "Daftar anggota belum bisa ditampilkan."
                : needsTeamGroup
                ? "Belum ada grup tim. Tambah dulu di halaman Grup tim."
                : listStatus === "loading"
                ? "Memuat…"
                : "Belum ada anggota di grup tim ini. Tambah anggota pertama."}
            </p>
          ) : (
            <ul>
              {members.map((m) => (
                <li key={m.id} className="border-b border-[var(--k-line)] py-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
                    <div className="min-w-0 sm:flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="min-w-0 break-words text-[15px] font-bold text-[var(--k-ink)]">{m.name}</span>
                        <span className={cn(badgeCls, ROLES[m.role ?? "engineer-staff"]?.cls ?? "bg-slate-100 text-slate-700")}>
                          {ROLES[m.role ?? "engineer-staff"]?.label ?? m.role}
                        </span>
                        {!m.is_active ? <span className={cn(badgeCls, "bg-slate-100 text-slate-700")}>Nonaktif</span> : null}
                      </div>
                      <p className="mt-1 break-words text-sm text-[var(--k-muted)]">{m.email}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 sm:gap-4">
                      <button
                        type="button"
                        className={cn(adminGhostBtn, "border-[var(--k-line)] text-[var(--k-signal)] hover:bg-red-50")}
                        aria-label={`Keluarkan ${m.name}`}
                        onClick={() => onRemoveMember(m)}
                      >
                        Keluarkan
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
        title="Tambah anggota"
        onClose={closePanel}
        footer={
          <>
            {formError ? (
              <p role="alert" className="w-full rounded-[10px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {formError}
              </p>
            ) : null}
            <button type="button" className={adminGhostBtn} onClick={closePanel} disabled={adding}>
              Batal
            </button>
            <button type="button" className={adminPrimaryBtn} onClick={onAddMember} disabled={adding || !selectedUserId}>
              {adding ? "Menyimpan…" : "Simpan"}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-[var(--k-muted)]">
            Untuk grup tim <b className="text-[var(--k-ink)]">{selectedTeamGroup?.name}</b>
          </p>
          {users.length === 0 ? (
            <p className="text-sm text-[var(--k-muted)]">
              {usersStatus === "failed"
                ? "Daftar pengguna belum bisa dimuat. Muat ulang halaman ini untuk menambah anggota."
                : usersStatus === "loading"
                ? "Memuat…"
                : "Belum ada staf Viriya yang bisa dipilih."}
            </p>
          ) : (
            <>
              <Field label="Pengguna" htmlFor="team-member-user">
                <select
                  id="team-member-user"
                  className={adminInput}
                  value={selectedUserId ?? ""}
                  onChange={(e) => setSelectedUserId(Number(e.target.value))}
                  disabled={adding}
                >
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {`${u.name} (${u.email})`}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Peran" htmlFor="team-member-role">
                <select
                  id="team-member-role"
                  className={adminInput}
                  value={selectedRole}
                  onChange={(e) => setSelectedRole(e.target.value as TeamMemberRole)}
                  disabled={adding}
                >
                  {(Object.keys(ROLES) as TeamMemberRole[]).map((r) => (
                    <option key={r} value={r}>
                      {ROLES[r].label}
                    </option>
                  ))}
                </select>
              </Field>
              <p className="text-sm text-[var(--k-muted)]">
                Kalau orang ini sudah menjadi anggota, perannya diganti dengan pilihan di atas.
              </p>
            </>
          )}
        </div>
      </SlideOver>
    </>
  );
}
