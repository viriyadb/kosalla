"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Info, Users, RefreshCw } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { SectionCard, Field, adminInput, adminPrimaryBtn, adminGhostBtn } from "@/components/admin/ui";

type User = {
  id: number;
  name?: string | null;
  email: string;
  master_role_id?: number | null;
  can_create?: boolean;
  can_review?: boolean;
  can_publish?: boolean;
};

type UsersResponse = { data: User[] } | User[];

function parseArray<T>(json: any): T[] {
  if (Array.isArray(json)) return json as T[];
  if (json?.data && Array.isArray(json.data)) return json.data as T[];
  return [];
}

function roleLabel(roleId?: number | null) {
  if (roleId === 1) return "Superadmin";
  if (roleId === 2) return "Staf Viriya";
  return "Peran tidak dikenal";
}

/** Izin yang benar-benar dimiliki, mis. "Menulis, menerbitkan". */
function accessLabel(u: User) {
  const parts = [u.can_create && "menulis", u.can_review && "meninjau", u.can_publish && "menerbitkan"].filter(Boolean).join(", ");
  return parts ? parts[0].toUpperCase() + parts.slice(1) : "Tanpa akses";
}

type Mode = "none" | "review_only" | "create_publish"  |"create_review_publish";

/** Label pilihan akses; nilai yang dikirim ke server tetap aslinya. */
const MODE_LABEL: Record<Mode, string> = {
  create_publish: "Menulis dan menerbitkan",
  review_only: "Meninjau saja",
  none: "Tanpa akses",
  create_review_publish: "Menulis, meninjau, dan menerbitkan",
};

function guessMode(u: User): Mode {
  const c = !!u.can_create;
  const r = !!u.can_review;
  const p = !!u.can_publish;

  if(c && r && p) return "create_review_publish";
  if (r && !c && !p) return "review_only";
  if (c && p && !r) return "create_publish";
  return "none";
}

export default function AdminUserArticlesAccessPage() {
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [okMsg, setOkMsg] = useState("");

  const [users, setUsers] = useState<User[]>([]);
  const [q, setQ] = useState("");

  const [pickedUser, setPickedUser] = useState<User | null>(null);
  const [mode, setMode] = useState<Mode>("create_publish");
  const [saving, setSaving] = useState(false);

  async function loadUsers(): Promise<User[]> {
    setLoading(true);
    setErr("");
    setOkMsg("");
    try {
      const json = await apiFetch<UsersResponse>("/admin/user-article-access");
      const list = parseArray<User>(json);

      // ✅ tampilkan hanya internal role 1/2
      const internal = list.filter((u) => u.master_role_id === 1 || u.master_role_id === 2);

      setUsers(internal);
      return internal;
    } catch (e: any) {
      setErr(e?.message || "Gagal memuat daftar akses.");
      setUsers([]);
      return [];
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadUsers().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    const kw = q.trim().toLowerCase();
    if (!kw) return users;
    return users.filter((u) => {
      const a = (u.email ?? "").toLowerCase();
      const b = (u.name ?? "").toLowerCase();
      return a.includes(kw) || b.includes(kw);
    });
  }, [users, q]);

  async function save() {
    if (!pickedUser) return;

    setSaving(true);
    setErr("");
    setOkMsg("");
    try {
      await apiFetch("/admin/user-article-access", {
        method: "POST",
        body: JSON.stringify({
          user_id: pickedUser.id,
          mode,
        }),
      });

      // reload biar update
      const fresh = await loadUsers();
      const refreshedPicked = fresh.find((u) => u.id === pickedUser.id) ?? null;
      setPickedUser(refreshedPicked);

      // kalau user masih ada, mode drop-down diset sesuai flag terbaru
      if (refreshedPicked) setMode(guessMode(refreshedPicked));

      // setelah loadUsers, karena loadUsers mengosongkan pesan
      setOkMsg(`Akses ${pickedUser.email} sekarang: ${MODE_LABEL[mode]}.`);
    } catch (e: any) {
      setErr(e?.message || "Gagal menyimpan akses.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      {/* INFO */}
      <SectionCard icon={<Info className="size-4" />} iconTone="sky" title="Tentang akses">
        <div className="text-sm text-slate-700">
          Atur siapa di tim internal yang boleh mengerjakan artikel:
          <ul className="mt-2 list-disc pl-5 text-slate-600">
            <li>
              <b>{MODE_LABEL.create_publish}</b>: menulis artikel dan menerbitkannya, tetapi tidak meninjau.
            </li>
            <li>
              <b>{MODE_LABEL.review_only}</b>: menyetujui atau menolak artikel orang lain.
            </li>
            <li>
              <b>{MODE_LABEL.create_review_publish}</b>: semua langkah.
            </li>
            <li>
              <b>{MODE_LABEL.none}</b>: tidak bisa mengerjakan artikel.
            </li>
          </ul>
          <div className="mt-2 text-xs text-slate-500">Hanya superadmin dan staf Viriya yang tampil di sini.</div>
        </div>
      </SectionCard>

      {/* PICK USER + MODE */}
      <SectionCard
        icon={<Users className="size-4" />}
        title="Atur akses"
        action={
          <button className={adminGhostBtn} onClick={() => loadUsers().catch(() => {})} disabled={loading}>
            <RefreshCw className="size-3.5" />
            Muat ulang
          </button>
        }
      >
        <Field label="Cari orang" htmlFor="access-search">
          <input
            id="access-search"
            className={adminInput}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Nama atau email"
          />
        </Field>

        {err ? (
          <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{err}</div>
        ) : null}
        {okMsg ? (
          <div role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">
            {okMsg}
          </div>
        ) : null}

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="md:col-span-2">
            <span className="mb-1.5 block text-sm font-semibold text-slate-700">Pilih orang</span>

            <div className="overflow-hidden rounded-xl border border-slate-200">
              {loading ? (
                <div className="p-4 text-sm text-slate-400">Memuat…</div>
              ) : filtered.length === 0 ? (
                <div className="p-4 text-sm text-slate-400">Tidak ada yang cocok.</div>
              ) : (
                filtered.map((u) => {
                  const active = pickedUser?.id === u.id;
                  const m = guessMode(u);
                  return (
                    <button
                      key={u.id}
                      className={[
                        "w-full border-b border-slate-100 px-4 py-3 text-left text-sm transition-colors last:border-b-0",
                        active ? "bg-teal-50" : "hover:bg-slate-50",
                      ].join(" ")}
                      onClick={() => {
                        setPickedUser(u);
                        setMode(m === "none" ? "create_publish" : m);
                        setOkMsg("");
                        setErr("");
                      }}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="font-semibold text-slate-900">{u.email}</div>
                          <div className="text-xs text-slate-500">
                            {[u.name, roleLabel(u.master_role_id)].filter(Boolean).join(" · ")}
                          </div>
                        </div>

                        <div className="text-right text-xs font-semibold text-slate-700">{accessLabel(u)}</div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div>
            <Field label="Akses" htmlFor="access-mode">
              <select
                id="access-mode"
                className={adminInput}
                value={mode}
                onChange={(e) => setMode(e.target.value as Mode)}
                disabled={!pickedUser}
              >
                <option value="create_publish">{MODE_LABEL.create_publish}</option>
                <option value="review_only">{MODE_LABEL.review_only}</option>
                <option value="none">{MODE_LABEL.none}</option>
                <option value="create_review_publish">{MODE_LABEL.create_review_publish}</option>
              </select>
            </Field>

            <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
              Dipilih: <b>{pickedUser ? pickedUser.email : "belum ada"}</b>
              {pickedUser && <div className="mt-1 text-slate-600">Akses saat ini: {accessLabel(pickedUser)}</div>}
            </div>

            <button
              className={`${adminPrimaryBtn} mt-3 w-full`}
              disabled={!pickedUser || saving}
              onClick={() => save().catch(() => {})}
            >
              {saving ? "Menyimpan…" : "Simpan akses"}
            </button>
          </div>
        </div>
      </SectionCard>

      <div className="text-xs text-slate-500">
        Pastikan ada minimal satu orang yang boleh meninjau, supaya artikel yang diajukan tidak menumpuk di antrean tinjauan.
      </div>
    </>
  );
}
