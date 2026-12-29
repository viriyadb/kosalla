"use client";

import { SURFACE } from "@/lib/surface";
import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import PageTitle from "@/components/portal/PageTitle";
import { changePassword, logout, updateProfile } from "@/lib/auth";

type Profile = {
  name?: string | null;
  email?: string | null;
  organization?: { id: number; name?: string | null } | null;
  location?: { id: number; name?: string | null } | null;
  master_role?: string | null;
  role?: string | null;
  phone?: string | null;
  address_line?: string | null;
  city?: string | null;
  postal_code?: string | null;
};

type ContactForm = {
  phone: string;
  address_line: string;
  city: string;
  postal_code: string;
};

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--k-petrol)]";
const INPUT = `min-h-11 w-full rounded-[10px] border border-[var(--k-line)] bg-white px-3 text-sm placeholder:text-[var(--k-muted)] disabled:opacity-60 aria-[invalid=true]:border-[var(--k-signal)] ${FOCUS}`;
const LABEL = "mb-1.5 block text-sm font-semibold text-[var(--k-ink)]";
const PRIMARY = `inline-flex min-h-11 items-center justify-center rounded-[10px] bg-[var(--k-petrol)] px-[18px] text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60 ${FOCUS}`;
const SECONDARY = `inline-flex min-h-11 items-center justify-center rounded-[10px] border border-[var(--k-petrol)] bg-white px-4 text-sm font-semibold text-[var(--k-petrol)] hover:bg-[var(--k-petrol-2)] disabled:opacity-60 ${FOCUS}`;
const SECTION = `${SURFACE} p-5 sm:p-6`;
const H2 = "text-lg font-extrabold text-[var(--k-ink)]";

/** Label peran di layar; nilai lain tampil apa adanya. */
const ROLE_LABEL: Record<string, string> = {
  viriyastaff: "Staf Viriya",
  custstaff: "Customer",
  superadmin: "Superadmin",
};

type PasswordField = "lama" | "baru" | "ulang";
type PasswordError = { field: PasswordField | null; message: string };

/** Isian kata sandi: label, tombol lihat/sembunyikan, dan pesan galat tepat di bawahnya. */
function PasswordInput({
  id,
  label,
  placeholder,
  autoComplete,
  autoFocus,
  value,
  onChange,
  error,
}: {
  id: string;
  label: string;
  placeholder: string;
  autoComplete: string;
  autoFocus?: boolean;
  value: string;
  onChange: (v: string) => void;
  error?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          className={`${INPUT} pr-12`}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-[var(--k-muted)] hover:text-[var(--k-ink)]"
          aria-label={visible ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
          tabIndex={-1}
        >
          {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-sm text-[var(--k-signal)]">
          {error}
        </p>
      )}
    </div>
  );
}

export default function ProfilePage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [profile, setProfile] = useState<Profile | null>(null);

  // form edit kontak (telp + alamat)
  const [form, setForm] = useState<ContactForm>({
    phone: "",
    address_line: "",
    city: "",
    postal_code: "",
  });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saveOk, setSaveOk] = useState("");

  // formulir ganti kata sandi
  const [showReset, setShowReset] = useState(false);
  const [cp, setCp] = useState("");
  const [np, setNp] = useState("");
  const [npc, setNpc] = useState("");
  const [resetLoading, setResetLoading] = useState(false);
  const [resetError, setResetError] = useState<PasswordError | null>(null);
  const [resetOk, setResetOk] = useState("");

  async function loadProfile() {
    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/session", {
        method: "GET",
        headers: { Accept: "application/json" },
        credentials: "include",
        cache: "no-store",
      });

      if (!res.ok) {
        setError(`Gagal memuat profil (${res.status}). Coba muat ulang halaman.`);
        setProfile(null);
        return;
      }

      const json = await res.json().catch(() => null);

      // normalize (session route: { ok:true, role, me:{...} } atau { ok:true, me:{ user:{...} } })
      const raw = json?.me ?? json?.user ?? null;
      const u = raw?.user ?? raw;

      if (!u) {
        setError("Data akun tidak ditemukan. Coba masuk lagi.");
        setProfile(null);
        return;
      }

      setProfile({
        name: u?.name ?? null,
        email: u?.email ?? null,
        organization: u?.organization ?? null,
        location: u?.location ?? null,
        master_role: u?.master_role ?? u?.role ?? json?.role ?? null,
        role: u?.role ?? u?.master_role ?? json?.role ?? null,
        phone: u?.phone ?? null,
        address_line: u?.address_line ?? null,
        city: u?.city ?? null,
        postal_code: u?.postal_code ?? null,
      });

      // sinkronkan form edit dengan nilai existing
      setForm({
        phone: u?.phone ?? "",
        address_line: u?.address_line ?? "",
        city: u?.city ?? "",
        postal_code: u?.postal_code ?? "",
      });
    } catch (e: any) {
      setError(e?.message ?? "Gagal memuat profil. Coba muat ulang halaman.");
      setProfile(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadProfile();
  }, []);

  const openReset = () => {
    setResetError(null);
    setResetOk("");
    setCp("");
    setNp("");
    setNpc("");
    setShowReset(true);
  };

  const submitReset = async () => {
    setResetError(null);
    setResetOk("");

    const fail = (field: PasswordField, message: string) => setResetError({ field, message });
    if (!cp.trim()) return fail("lama", "Kata sandi lama wajib diisi.");
    if (!np.trim()) return fail("baru", "Kata sandi baru wajib diisi.");
    if (np.length < 8) return fail("baru", "Kata sandi baru minimal 8 karakter.");
    if (np !== npc) return fail("ulang", "Ulangan kata sandi baru tidak sama.");

    try {
      setResetLoading(true);
      const res = await changePassword(cp, np, npc);

      setResetOk(res?.message ?? "Kata sandi berhasil diganti. Silakan masuk lagi.");

      // BE kamu revoke semua token => FE wajib logout supaya bersih
      await logout().catch(() => {});
      router.replace("/login");
    } catch (e: any) {
      setResetError({ field: null, message: e?.message ?? "Gagal mengganti kata sandi." });
    } finally {
      setResetLoading(false);
    }
  };

  async function handleSaveContact() {
    setSaving(true);
    setSaveError("");
    setSaveOk("");
    try {
      const res = await updateProfile({
        phone: form.phone.trim() || null,
        address_line: form.address_line.trim() || null,
        city: form.city.trim() || null,
        postal_code: form.postal_code.trim() || null,
      });

      // backend mengembalikan { user: {...} } identik GET /auth/me
      const u = (res as any)?.user ?? null;
      if (u) {
        setProfile((prev) => ({
          ...(prev ?? {}),
          phone: u?.phone ?? null,
          address_line: u?.address_line ?? null,
          city: u?.city ?? null,
          postal_code: u?.postal_code ?? null,
        }));
        setForm({
          phone: u?.phone ?? "",
          address_line: u?.address_line ?? "",
          city: u?.city ?? "",
          postal_code: u?.postal_code ?? "",
        });
      }

      setSaveOk("Profil berhasil diperbarui.");
    } catch (e: any) {
      setSaveError(e?.message ?? "Gagal menyimpan profil.");
    } finally {
      setSaving(false);
    }
  }

  const role = profile?.master_role ?? profile?.role ?? "";
  const account: [string, string | null | undefined][] = [
    ["Nama", profile?.name],
    ["Email", profile?.email],
    ["Peran", ROLE_LABEL[role] ?? role],
    ["Organisasi", profile?.organization?.name],
  ];
  const passwordError = (field: PasswordField) => (resetError?.field === field ? resetError.message : undefined);

  return (
    <div className="max-w-[900px]">
      <PageTitle
        title="Profil"
        subtitle="Data akun Anda di Kosalla."
        action={
          <button type="button" onClick={loadProfile} disabled={loading} className={SECONDARY}>
            Muat ulang
          </button>
        }
      />

      {error && (
        <div role="alert" className="mt-6 rounded-[10px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <p className="mt-8 text-[var(--k-muted)]">Memuat profil…</p>
      ) : (
        profile && (
          <div className="mt-6 space-y-5">
            <section aria-labelledby="profil-akun" className={SECTION}>
              <h2 id="profil-akun" className={H2}>
                Data akun
              </h2>
              <dl className="mt-4 grid gap-x-8 gap-y-4 sm:grid-cols-2">
                {account.map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <dt className="text-[13px] text-[var(--k-muted)]">{label}</dt>
                    <dd className={`mt-0.5 break-words text-[15px] ${value ? "font-semibold" : "text-[var(--k-muted)]"}`}>
                      {value || "Belum diisi"}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="mt-4 max-w-[480px] text-[13.5px] text-[var(--k-muted)]">
                Data ini diatur admin. Hubungi admin Kosalla kalau ada yang perlu diubah.
              </p>
            </section>

            <section aria-labelledby="profil-kontak" className={SECTION}>
              <h2 id="profil-kontak" className={H2}>
                Data kontak
              </h2>
              <p className="mt-1 text-sm text-[var(--k-muted)]">
                Nomor telepon dan alamat Anda.{profile.location?.name ? ` Lokasi terdaftar: ${profile.location.name}.` : ""}
              </p>

              <div className="mt-4 grid max-w-[620px] gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="profil-telepon" className={LABEL}>
                    Nomor telepon
                  </label>
                  <input
                    id="profil-telepon"
                    type="tel"
                    inputMode="tel"
                    maxLength={30}
                    className={INPUT}
                    placeholder="cth. 0811222333"
                    value={form.phone}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        // hanya angka + karakter telepon umum (+, -, spasi, kurung)
                        phone: e.target.value.replace(/[^0-9+\-\s()]/g, ""),
                      }))
                    }
                    disabled={saving}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="profil-alamat" className={LABEL}>
                    Alamat
                  </label>
                  <input
                    id="profil-alamat"
                    type="text"
                    maxLength={255}
                    className={INPUT}
                    placeholder="Jl. Contoh No. 123, RT/RW"
                    value={form.address_line}
                    onChange={(e) => setForm((f) => ({ ...f, address_line: e.target.value }))}
                    disabled={saving}
                  />
                </div>

                <div>
                  <label htmlFor="profil-kota" className={LABEL}>
                    Kota
                  </label>
                  <input
                    id="profil-kota"
                    type="text"
                    maxLength={100}
                    className={INPUT}
                    placeholder="cth. Bandung"
                    value={form.city}
                    onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
                    disabled={saving}
                  />
                </div>

                <div>
                  <label htmlFor="profil-kode-pos" className={LABEL}>
                    Kode pos
                  </label>
                  <input
                    id="profil-kode-pos"
                    type="text"
                    inputMode="numeric"
                    maxLength={10}
                    className={INPUT}
                    placeholder="cth. 40123"
                    value={form.postal_code}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        // kode pos hanya digit
                        postal_code: e.target.value.replace(/\D/g, ""),
                      }))
                    }
                    disabled={saving}
                  />
                </div>
              </div>

              {saveError && (
                <p role="alert" className="mt-4 text-sm text-[var(--k-signal)]">
                  {saveError}
                </p>
              )}
              {saveOk && (
                <p role="status" className="mt-4 text-sm font-semibold text-[var(--k-petrol)]">
                  {saveOk}
                </p>
              )}
              <button type="button" onClick={handleSaveContact} disabled={saving} className={`mt-4 ${PRIMARY}`}>
                {saving ? "Menyimpan…" : "Simpan"}
              </button>
            </section>

            <section aria-labelledby="profil-sandi" className={SECTION}>
              <h2 id="profil-sandi" className={H2}>
                Kata sandi
              </h2>
              {!showReset ? (
                <>
                  <p className="mt-1 text-sm text-[var(--k-muted)]">Ganti kata sandi akun Anda kapan saja dari sini.</p>
                  <button type="button" onClick={openReset} className={`mt-4 ${SECONDARY}`}>
                    Ganti kata sandi
                  </button>
                </>
              ) : (
                <form
                  noValidate
                  className="mt-4 max-w-[420px] space-y-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!resetLoading) submitReset();
                  }}
                >
                  <PasswordInput
                    id="profil-sandi-lama"
                    label="Kata sandi lama"
                    placeholder="Kata sandi yang dipakai sekarang"
                    autoComplete="current-password"
                    autoFocus
                    value={cp}
                    onChange={setCp}
                    error={passwordError("lama")}
                  />
                  <PasswordInput
                    id="profil-sandi-baru"
                    label="Kata sandi baru"
                    placeholder="Minimal 8 karakter"
                    autoComplete="new-password"
                    value={np}
                    onChange={setNp}
                    error={passwordError("baru")}
                  />
                  <p className="!mt-1.5 text-sm text-[var(--k-muted)]">
                    Minimal 8 karakter, berisi huruf besar, huruf kecil, angka, dan simbol.
                  </p>
                  <PasswordInput
                    id="profil-sandi-ulang"
                    label="Ulangi kata sandi baru"
                    placeholder="Tulis sekali lagi kata sandi baru"
                    autoComplete="new-password"
                    value={npc}
                    onChange={setNpc}
                    error={passwordError("ulang")}
                  />

                  {resetError && resetError.field === null && (
                    <p role="alert" className="text-sm text-[var(--k-signal)]">
                      {resetError.message}
                    </p>
                  )}
                  {resetOk && (
                    <p role="status" className="text-sm font-semibold text-[var(--k-petrol)]">
                      {resetOk}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <button type="submit" disabled={resetLoading} className={PRIMARY}>
                      {resetLoading ? "Menyimpan…" : "Simpan kata sandi"}
                    </button>
                    <button type="button" onClick={() => setShowReset(false)} disabled={resetLoading} className={SECONDARY}>
                      Batal
                    </button>
                  </div>
                </form>
              )}
            </section>
          </div>
        )
      )}
    </div>
  );
}
