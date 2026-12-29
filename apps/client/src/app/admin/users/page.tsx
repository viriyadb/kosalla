"use client";

import { LIST_SURFACE } from "@/lib/surface";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Users,
  ShieldCheck,
  User as UserIcon,
  X,
  Mail,
  Building2,
  MapPin,
  Phone,
  Home,
  KeyRound,
  Eye,
  EyeOff,
} from "lucide-react";
import { getOrganizations } from "@/lib/organizations";
import { getLocations } from "@/lib/locations";
import { createUser, deleteUser, getMasterRoles, getUsers, updateUser, type AdminUser } from "@/lib/users";
import { PageHead, StatCard, Field, adminInput, adminPrimaryBtn, adminGhostBtn } from "@/components/admin/ui";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { SlideOver } from "@/components/admin/SlideOver";
import CeoToggle from "@/components/admin/CeoToggle";
import AccountStatusPanel from "@/components/admin/AccountStatusPanel";

type Org = { id: number; name: string };
type Loc = { id: number; name: string; organization_id: number };
type Role = { id: number; name: string; description?: string | null };

function userRoleName(u: any): string {
  return String(u?.masterRole?.name ?? u?.master_role?.name ?? "").toLowerCase();
}
/* Lencana status: bulat penuh, 13 px tebal (SPEC gaya baru). */
const badgeCls = "inline-block rounded-full px-3 py-1 text-[13px] font-bold";
const mutedBadge = "bg-slate-100 text-slate-700";

function roleBadge(role: string): { label: string; cls: string } {
  if (role === "superadmin") return { label: "Superadmin", cls: "bg-[var(--k-marigold-2)] text-[#7a4a06]" };
  if (role === "viriyastaff") return { label: "Staf Viriya", cls: "bg-[var(--k-petrol-2)] text-[var(--k-petrol)]" };
  if (role === "custstaff") return { label: "Customer", cls: "border border-[var(--k-line)] bg-white text-[var(--k-ink)]" };
  return { label: role || "-", cls: mutedBadge };
}
function userInitials(name?: string | null): string {
  return (
    String(name ?? "").trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("") || "U"
  );
}
function fieldVal(value?: string | null): string {
  return value && String(value).trim() !== "" ? String(value) : "—";
}

export default function AdminUsersPage() {
  const [error, setError] = useState<string>("");
  const [notice, setNotice] = useState(""); // pesan berhasil di halaman
  const [loading, setLoading] = useState(true);

  const [orgs, setOrgs] = useState<Org[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [listStatus, setListStatus] = useState<"loading" | "ready" | "failed">("loading");

  // drawer detail user (read-only)
  const [detailUser, setDetailUser] = useState<any | null>(null);

  // modal reset password (superadmin set password user lain)
  const [resetUser, setResetUser] = useState<any | null>(null);
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [resetError, setResetError] = useState("");
  const [resetLoading, setResetLoading] = useState(false);
  const [resetOk, setResetOk] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);

  // filter & search (eksekusi di backend)
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState(""); // "" = semua peran
  const [total, setTotal] = useState(0);
  const [truncated, setTruncated] = useState(false);
  // Permintaan daftar terakhir: jawaban pencarian lama yang datang terlambat diabaikan.
  const lastRequest = useRef(0);

  // locations (hidden in UI, but used for auto-assign)
  const [locs, setLocs] = useState<Loc[]>([]);
  const [loadingLocs, setLoadingLocs] = useState(false);

  // panel "Tambah pengguna": isian disimpan di sini, jadi tetap ada walau panel ditutup
  const [panelOpen, setPanelOpen] = useState(false);
  const [formError, setFormError] = useState("");
  const [selectedOrgId, setSelectedOrgId] = useState<number | "">("");
  const [masterRoleId, setMasterRoleId] = useState<number | "">("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // Role CEO (fitur 15): penanda untuk Viriya Staff.
  const [isCeo, setIsCeo] = useState(false);

  // hidden location_id (auto)
  const [locationId, setLocationId] = useState<number | "">("");

  const [creating, setCreating] = useState(false);

  const staffRoleSelected = useMemo(
    () => roles.find((r) => r.id === masterRoleId)?.name.toLowerCase() === "viriyastaff",
    [roles, masterRoleId]
  );

  function patchUser(saved: AdminUser) {
    setDetailUser((d: typeof detailUser) => (d && d.id === saved?.id ? { ...d, ...saved } : d));
    setUsers((list) => list.map((u) => (u.id === saved?.id ? { ...u, ...saved } : u)));
  }

  const autoLocation = useMemo(() => {
    if (!selectedOrgId) return null;
    if (locationId !== "" && locationId !== null) {
      return locs.find((l) => l.id === Number(locationId)) ?? null;
    }
    return locs[0] ?? null;
  }, [selectedOrgId, locs, locationId]);

  async function refreshUsers(params?: { search?: string; role?: string }) {
    const request = ++lastRequest.current;
    let json;
    try {
      json = await getUsers(params);
    } catch (e) {
      if (request === lastRequest.current) throw e;
      return;
    }
    if (request !== lastRequest.current) return;
    setTruncated(Boolean(json?.truncated));
    setUsers(Array.isArray(json?.data) ? json.data : []);
    setTotal(typeof json?.total === "number" ? json.total : (Array.isArray(json?.data) ? json.data.length : 0));
    setListStatus("ready");
  }

  useEffect(() => {
    (async () => {
      try {
        setError("");
        setLoading(true);

        const [orgJson, roleJson] = await Promise.all([
          getOrganizations(),
          getMasterRoles(),
        ]);

        const orgsArr = Array.isArray(orgJson)
          ? orgJson
          : Array.isArray((orgJson as any)?.data)
          ? (orgJson as any).data
          : [];

        setOrgs(orgsArr);
        setRoles(Array.isArray(roleJson) ? roleJson : []);
        // daftar user di-fetch oleh effect debounce (search/roleFilter) di bawah
      } catch (e: any) {
        setError(e?.message ?? "Gagal memuat data.");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // fetch user saat search/roleFilter berubah (debounce 350ms) — termasuk load awal
  useEffect(() => {
    const t = setTimeout(() => {
      refreshUsers({ search, role: roleFilter }).catch((e: any) => {
        setError(e?.message ?? "Gagal memuat daftar pengguna.");
        setListStatus("failed");
      });
    }, 350);
    return () => clearTimeout(t);
  }, [search, roleFilter]);

  // tutup drawer detail dengan Esc
  useEffect(() => {
    if (!detailUser) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDetailUser(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [detailUser]);

  // fetch locations when org changes (hidden)
  useEffect(() => {
    (async () => {
      try {
        setFormError("");
        setLocs([]);
        setLocationId("");

        if (!selectedOrgId) return;

        setLoadingLocs(true);
        const json = await getLocations(Number(selectedOrgId));

        // lib/getLocations biasanya sudah return array, tapi kita tetap robust:
        const rows = Array.isArray(json)
          ? (json as any[])
          : Array.isArray((json as any)?.data)
          ? (json as any).data
          : [];

        setLocs(rows as Loc[]);

        // AUTO: pakai lokasi pertama (kalau single location ya otomatis benar)
        if (rows.length >= 1) {
          setLocationId((rows[0] as any).id);
        } else {
          setLocationId("");
        }
      } catch (e: any) {
        setFormError(e?.message ?? "Gagal memuat lokasi.");
      } finally {
        setLoadingLocs(false);
      }
    })();
  }, [selectedOrgId]);

  function openPanel() {
    setFormError("");
    setNotice("");
    setPanelOpen(true);
  }

  // Selama menyimpan panel tetap terbuka, supaya pesan galatnya tidak luput.
  function closePanel() {
    if (!creating) setPanelOpen(false);
  }

  function resetForm() {
    setSelectedOrgId("");
    setMasterRoleId("");
    setIsCeo(false);
    setName("");
    setEmail("");
    setPassword("");
  }

  async function reloadAfterChange() {
    try {
      await refreshUsers({ search, role: roleFilter });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat ulang daftar pengguna.");
    }
  }

  async function onCreate() {
    try {
      setFormError("");

      if (!selectedOrgId) throw new Error("Organisasi wajib dipilih.");
      if (!masterRoleId) throw new Error("Peran wajib dipilih.");
      if (!name.trim()) throw new Error("Nama wajib diisi.");
      if (!email.trim()) throw new Error("Email wajib diisi.");
      if (!password.trim()) throw new Error("Kata sandi wajib diisi.");

      // karena location hidden, kita wajib pastikan org punya minimal 1 location
      const resolvedLocationId =
        locationId !== "" && locationId !== null
          ? Number(locationId)
          : locs.length >= 1
          ? locs[0].id
          : null;

      if (!resolvedLocationId) {
        throw new Error("Organisasi ini belum punya lokasi. Buat lokasinya dulu.");
      }

      setCreating(true);

      await createUser({
        name: name.trim(),
        email: email.trim(),
        password,
        organization_id: Number(selectedOrgId),
        location_id: resolvedLocationId, // tetap terisi walau UI disembunyikan
        master_role_id: Number(masterRoleId),
        is_ceo: staffRoleSelected && isCeo,
      });
    } catch (e: any) {
      setFormError(e?.message ?? "Gagal menambahkan pengguna.");
      return;
    } finally {
      setCreating(false);
    }

    // Akun sudah dibuat: tutup panel dulu, supaya gagal memuat daftar tidak mengundang simpan dua kali.
    setPanelOpen(false);
    setError("");
    setNotice(`Pengguna ${name.trim()} berhasil ditambahkan.`);
    resetForm();
    await reloadAfterChange();
  }

  async function onDelete(u: Pick<AdminUser, "id" | "name">) {
    if (!window.confirm(`Hapus pengguna ${u.name}? Tindakan ini tidak bisa dibatalkan.`)) return;
    setError("");
    setNotice("");
    try {
      await deleteUser(u.id);
    } catch (e: any) {
      setError(e?.message ?? "Gagal menghapus pengguna.");
      return;
    }
    await reloadAfterChange();
  }

  function openReset(u: any) {
    setResetUser(u);
    setNewPw("");
    setConfirmPw("");
    setResetError("");
    setResetOk(false);
    setShowNewPw(false);
    setShowConfirmPw(false);
  }

  // Validasi password selaras policy backend (UpdateUserRequest): min 8,
  // huruf besar+kecil, angka, simbol. Dicek di sini agar tidak hit API kalau lemah.
  function validatePw(pw: string): string | null {
    if (pw.length < 8) return "Kata sandi minimal 8 karakter.";
    if (!/[a-z]/.test(pw)) return "Harus ada huruf kecil.";
    if (!/[A-Z]/.test(pw)) return "Harus ada huruf besar.";
    if (!/[0-9]/.test(pw)) return "Harus ada angka.";
    if (!/[^A-Za-z0-9]/.test(pw)) return "Harus ada simbol.";
    return null;
  }

  async function onResetSubmit() {
    if (!resetUser) return;
    setResetError("");

    const pwErr = validatePw(newPw);
    if (pwErr) {
      setResetError(pwErr);
      return;
    }
    if (newPw !== confirmPw) {
      setResetError("Ulangan kata sandi tidak sama.");
      return;
    }

    try {
      setResetLoading(true);
      await updateUser(resetUser.id, { password: newPw }); // endpoint existing
      setResetOk(true);
      setNewPw("");
      setConfirmPw("");
      setTimeout(() => setResetUser(null), 1200);
    } catch (e: any) {
      setResetError(e?.message ?? "Gagal mengganti kata sandi.");
    } finally {
      setResetLoading(false);
    }
  }

  const canCreate =
    !!selectedOrgId &&
    !!masterRoleId &&
    !!name.trim() &&
    !!email.trim() &&
    !!password.trim() &&
    !loadingLocs &&
    !creating &&
    // karena location hidden, kita require org punya minimal 1 location
    (locationId !== "" || locs.length >= 1);

  if (loading) return <div className="py-10 text-center text-sm text-[var(--k-muted)]">Memuat…</div>;

  const filtered = !!search || !!roleFilter;

  return (
    <>
      <div className="space-y-6">
        <PageHead
          title="Pengguna"
          subtitle="Satu akun terhubung ke satu organisasi."
          action={
            <button type="button" className={adminPrimaryBtn} onClick={openPanel}>
              Tambah pengguna
            </button>
          }
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard icon={<Users className="size-5" />} tone="teal" value={users.length} label="Total pengguna" />
          <StatCard
            icon={<ShieldCheck className="size-5" />}
            tone="amber"
            value={users.filter((u) => ["superadmin", "viriyastaff"].includes(userRoleName(u))).length}
            label="Staf Viriya dan superadmin"
          />
          <StatCard
            icon={<UserIcon className="size-5" />}
            tone="blue"
            value={users.filter((u) => userRoleName(u) === "custstaff").length}
            label="Customer"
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

        {/* Cari & saring */}
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="sm:w-72">
            <Field label="Cari" htmlFor="users-search">
              <input
                id="users-search"
                type="text"
                className={adminInput}
                placeholder="Nama atau email"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </Field>
          </div>
          <div className="sm:w-56">
            <Field label="Peran" htmlFor="users-role-filter">
              <select
                id="users-role-filter"
                className={adminInput}
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
              >
                <option value="">Semua peran</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.name}>
                    {roleBadge(r.name.toLowerCase()).label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </div>

        {/* Daftar */}
        <div>
          <div className={LIST_SURFACE}>
            {users.length === 0 ? (
              <p className="border-b border-[var(--k-line)] py-8 text-center text-sm text-[var(--k-muted)]">
                {listStatus === "loading"
                  ? "Memuat…"
                  : listStatus === "failed"
                  ? "Daftar pengguna belum bisa ditampilkan."
                  : filtered
                  ? "Tidak ada pengguna yang cocok dengan pencarian."
                  : "Belum ada pengguna."}
              </p>
            ) : (
              <ul>
                {users.map((u) => {
                  const rb = roleBadge(userRoleName(u));
                  return (
                    <li
                      key={u.id}
                      className="flex flex-col gap-3 border-b border-[var(--k-line)] py-4 xl:flex-row xl:items-center xl:gap-5"
                    >
                      <div className="min-w-0 xl:flex-1">
                        <p className="break-words text-[15px] font-bold text-[var(--k-ink)]">{u.name}</p>
                        <p className="break-words text-sm text-[var(--k-muted)]">{u.email}</p>
                      </div>
                      <p className="min-w-0 break-words text-sm text-[var(--k-ink)] xl:w-40">{u.organization?.name ?? "-"}</p>
                      <div className="flex flex-wrap gap-2 xl:w-44">
                        <span className={cn(badgeCls, rb.cls)}>{rb.label}</span>
                        {u.is_ceo && <span className={cn(badgeCls, "bg-[var(--k-violet-2)] text-[var(--k-violet)]")}>CEO</span>}
                        {u.is_active === false && <span className={cn(badgeCls, mutedBadge)}>Nonaktif</span>}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className={adminGhostBtn} aria-label={`Detail ${u.name}`} onClick={() => setDetailUser(u)}>
                          Detail
                        </button>
                        <button type="button" className={adminGhostBtn} aria-label={`Ganti kata sandi ${u.name}`} onClick={() => openReset(u)}>
                          Ganti kata sandi
                        </button>
                        <button
                          type="button"
                          className={cn(adminGhostBtn, "border-[var(--k-line)] text-[var(--k-signal)] hover:bg-red-50")}
                          aria-label={`Hapus ${u.name}`}
                          onClick={() => onDelete(u)}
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
          {users.length > 0 && (
            <p className="mt-4 text-sm text-[var(--k-muted)]">
              {truncated
                ? `Menampilkan ${users.length} pertama dari ${total} pengguna`
                : filtered
                ? `Menampilkan ${users.length} dari ${total} pengguna`
                : `${total} pengguna terdaftar`}
            </p>
          )}
        </div>
      </div>

      {/* Panel tambah pengguna */}
      <SlideOver
        open={panelOpen}
        title="Tambah pengguna"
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
            <button type="button" className={adminPrimaryBtn} onClick={onCreate} disabled={!canCreate}>
              {creating ? "Menyimpan…" : "Simpan"}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <Field label="Organisasi" htmlFor="user-org">
              <select
                id="user-org"
                className={adminInput}
                value={selectedOrgId}
                onChange={(e) => setSelectedOrgId(e.target.value ? Number(e.target.value) : "")}
              >
                <option value="">Pilih organisasi</option>
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </Field>

            {selectedOrgId ? (
              <p className="mt-1.5 text-sm text-[var(--k-muted)]">
                {loadingLocs ? (
                  "Memuat lokasi…"
                ) : autoLocation ? (
                  <>
                    Lokasi: <b>{autoLocation.name}</b>
                    {locs.length > 1 ? " (otomatis memakai lokasi pertama)" : null}
                  </>
                ) : (
                  <span className="text-red-700">
                    Organisasi ini belum punya lokasi, jadi pengguna baru belum bisa dibuat.
                  </span>
                )}
              </p>
            ) : null}
          </div>

          <Field label="Peran" htmlFor="user-role">
            <select
              id="user-role"
              className={adminInput}
              value={masterRoleId}
              onChange={(e) => setMasterRoleId(e.target.value ? Number(e.target.value) : "")}
            >
              <option value="">Pilih peran</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {roleBadge(r.name.toLowerCase()).label}
                </option>
              ))}
            </select>
          </Field>

          {staffRoleSelected && (
            <label className="flex min-h-11 items-start gap-2 text-sm text-[var(--k-ink)]">
              <input type="checkbox" className="mt-0.5" checked={isCeo} onChange={(e) => setIsCeo(e.target.checked)} />
              <span>
                <span className="font-semibold">CEO</span>: lihat dan balas semua tiket dari semua organisasi
              </span>
            </label>
          )}

          <Field label="Nama" htmlFor="user-name">
            <input
              id="user-name"
              className={adminInput}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nama lengkap"
              autoComplete="off"
            />
          </Field>

          <Field label="Email" htmlFor="user-email">
            <input
              id="user-email"
              className={adminInput}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="email@domain.com"
              autoComplete="off"
            />
          </Field>

          <Field label="Kata sandi" htmlFor="user-password">
            <input
              id="user-password"
              className={adminInput}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min. 8, huruf besar/kecil, angka, simbol"
              autoComplete="new-password"
              type="password"
            />
          </Field>
        </div>
      </SlideOver>

      {/* Drawer Detail User (read-only) */}
      <div
        className={cn(
          "fixed inset-0 z-40 transition-opacity duration-300",
          detailUser ? "opacity-100" : "pointer-events-none opacity-0"
        )}
      >
        {/* overlay */}
        <button
          type="button"
          aria-label="Tutup detail"
          className="absolute inset-0 bg-black/40"
          onClick={() => setDetailUser(null)}
        />

        {/* panel kanan */}
        <aside
          className={cn(
            "absolute right-0 top-0 flex h-full w-full max-w-[30rem] flex-col overflow-y-auto bg-white shadow-2xl transition-transform duration-300",
            detailUser ? "translate-x-0" : "translate-x-full"
          )}
        >
          {detailUser && (
            <>
              {/* header */}
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-5">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-teal-600 text-sm font-bold text-white">
                    {userInitials(detailUser.name)}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-base font-bold text-slate-900">
                      {fieldVal(detailUser.name)}
                    </p>
                    <span
                      className={cn(
                        badgeCls,
                        "mt-1",
                        roleBadge(userRoleName(detailUser)).cls
                      )}
                    >
                      {roleBadge(userRoleName(detailUser)).label}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailUser(null)}
                  aria-label="Tutup"
                  className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="size-4" />
                </button>
              </div>

              {/* body */}
              <div className="space-y-6 px-6 py-5">
                {/* Identitas */}
                <section className="space-y-3">
                  <h3 className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
                    Identitas
                  </h3>
                  <DetailField icon={<Mail className="size-4" />} label="Email" value={fieldVal(detailUser.email)} />
                  <DetailField icon={<Building2 className="size-4" />} label="Organisasi" value={fieldVal(detailUser.organization?.name)} />
                  <DetailField icon={<MapPin className="size-4" />} label="Lokasi" value={fieldVal(detailUser.location?.name)} />
                </section>

                {/* Nonaktifkan akun (fitur 17) */}
                <section className="space-y-3">
                  <h3 className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
                    Status akun
                  </h3>
                  <AccountStatusPanel user={detailUser} onSaved={patchUser} />
                </section>

                {userRoleName(detailUser) === "viriyastaff" && (
                  <section className="space-y-3">
                    <h3 className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
                      Peran tambahan
                    </h3>
                    <CeoToggle user={detailUser} onSaved={patchUser} />
                  </section>
                )}

                {/* Kontak */}
                <section className="space-y-3">
                  <h3 className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
                    Kontak
                  </h3>
                  <DetailField icon={<Phone className="size-4" />} label="Telepon" value={fieldVal(detailUser.phone)} />
                  <DetailField icon={<Home className="size-4" />} label="Alamat" value={fieldVal(detailUser.address_line)} />
                  <DetailField icon={<Building2 className="size-4" />} label="Kota" value={fieldVal(detailUser.city)} />
                  <DetailField icon={<MapPin className="size-4" />} label="Kode pos" value={fieldVal(detailUser.postal_code)} />
                </section>
              </div>
            </>
          )}
        </aside>
      </div>

      {/* Modal Reset Password (superadmin set password user lain) */}
      <Dialog open={!!resetUser} onOpenChange={(o) => { if (!o) setResetUser(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="size-5 text-teal-600" /> Ganti kata sandi
            </DialogTitle>
            <DialogDescription>
              Buat kata sandi baru untuk <b>{resetUser?.name}</b>. Pengguna ini akan masuk dengan kata sandi tersebut.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div>
              <label htmlFor="reset-new-password" className="mb-1.5 block text-sm font-semibold text-slate-800">
                Kata sandi baru
              </label>
              <div className="relative">
                <input
                  id="reset-new-password"
                  type={showNewPw ? "text" : "password"}
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  placeholder="Min. 8, huruf besar/kecil, angka, simbol"
                  className={cn(adminInput, "pr-10")}
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPw((v) => !v)}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 transition-colors hover:text-slate-600"
                  aria-label={showNewPw ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                  tabIndex={-1}
                >
                  {showNewPw ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="reset-confirm-password" className="mb-1.5 block text-sm font-semibold text-slate-800">
                Ulangi kata sandi baru
              </label>
              <div className="relative">
                <input
                  id="reset-confirm-password"
                  type={showConfirmPw ? "text" : "password"}
                  value={confirmPw}
                  onChange={(e) => setConfirmPw(e.target.value)}
                  placeholder="Ketik sekali lagi"
                  className={cn(adminInput, "pr-10")}
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPw((v) => !v)}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 transition-colors hover:text-slate-600"
                  aria-label={showConfirmPw ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                  tabIndex={-1}
                >
                  {showConfirmPw ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>
            {resetError && <p className="text-sm text-red-600">{resetError}</p>}
            {resetOk && <p className="text-sm text-teal-600">Kata sandi berhasil diganti.</p>}
          </div>

          <DialogFooter>
            <button className={adminGhostBtn} onClick={() => setResetUser(null)} disabled={resetLoading}>
              Batal
            </button>
            <button className={adminPrimaryBtn} onClick={onResetSubmit} disabled={resetLoading}>
              {resetLoading ? "Menyimpan…" : "Simpan kata sandi"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function DetailField({
  icon,
  label,
  value,
}: {
  icon?: ReactNode;
  label: string;
  value: string;
}) {
  const empty = value === "—";
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">{label}</p>
      <div className="mt-1 flex items-center gap-2">
        {icon && <span className="text-slate-400">{icon}</span>}
        <p className={cn("truncate text-sm font-semibold", empty ? "italic text-slate-300" : "text-slate-900")}>
          {value}
        </p>
      </div>
    </div>
  );
}
