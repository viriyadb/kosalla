"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "@/components/NavLink";
import { useRouter, useSearchParams } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { logout } from "@/lib/auth";
import { fetchAllPages } from "@/lib/fetch-all-pages";
import { adminPrimaryBtn } from "@/components/admin/ui";

type Product = { id: number; name: string };
type Organization = { id: number; name: string };

type User = {
  id: number;
  name?: string | null;
  email: string;
  master_role_id?: number | null; // penting untuk filter internal
};

type ReviewerAssignment = {
  id: number;
  organization_id: number | null;
  product_id: number;
  reviewer_user_id: number;

  // nama dari server (kolom datar)
  organization_name?: string | null;
  product_name?: string | null;
  reviewer_email?: string | null;
};

type Paginated<T> = {
  data: T[];
  current_page?: number;
  per_page?: number;
  total?: number;
  last_page?: number;
};

type AdminOrgsResponse = Paginated<Organization> | Organization[] | { data?: Organization[] };
type AdminUsersResponse = Paginated<User> | User[] | { data?: User[] };
type ReviewerAssignmentsResponse = ReviewerAssignment[] | { data?: ReviewerAssignment[] };

function parseArray<T>(json: any): T[] {
  if (Array.isArray(json)) return json as T[];
  if (json?.data && Array.isArray(json.data)) return json.data as T[];
  return [];
}

function buildQuery(params: Record<string, any>) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v === undefined || v === null || v === "") return;
    sp.set(k, String(v));
  });
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

export default function AdminUserArticleReviewersPage() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // filter state (opsional)
  const [scopeFilter, setScopeFilter] = useState<string>(searchParams.get("scope") || "");
  const [productFilter, setProductFilter] = useState<string>(searchParams.get("product_id") || "");
  const [orgFilter, setOrgFilter] = useState<string>(searchParams.get("org_id") || "");

  // form state
  const [scope, setScope] = useState<"global" | "org">("global");
  const [organizationId, setOrganizationId] = useState<string>("");
  const [productId, setProductId] = useState<string>("");
  const [email, setEmail] = useState<string>("");
  const [picked, setPicked] = useState<User | null>(null);

  // data
  const [products, setProducts] = useState<Product[]>([]);
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [assignments, setAssignments] = useState<ReviewerAssignment[]>([]);

  // ui state
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string>("");

  // user search
  const [searching, setSearching] = useState(false);
  const [userResults, setUserResults] = useState<User[]>([]);

  const doLogout = async () => {
    await logout().catch(() => {});
    router.replace("/login");
  };

  async function loadRef() {
    const [p, o] = await Promise.all([
      fetchAllPages<Product>("/admin/master-products"),
      apiFetch<AdminOrgsResponse>("/admin/organizations?per_page=200"),
    ]);
    setProducts(p);
    setOrgs(parseArray<Organization>(o));
  }

  async function loadAssignments() {
    // kalau backend support filter param, kita ikut; kalau tidak, aman (ignored)
    const qs = buildQuery({
      scope: scopeFilter,
      product_id: productFilter,
      org_id: orgFilter,
    });

    const a = await apiFetch<ReviewerAssignmentsResponse>(`/admin/user-article-reviewers${qs}`);
    setAssignments(parseArray<ReviewerAssignment>(a));
  }

  async function loadAll() {
    setLoading(true);
    setErr("");
    try {
      await loadRef();
      await loadAssignments();

      router.replace(
        `/admin/user-articles/reviewers${buildQuery({
          scope: scopeFilter,
          product_id: productFilter,
          org_id: orgFilter,
        })}`
      );
    } catch (e: any) {
      setErr(e?.message || "Gagal memuat peninjau artikel.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function searchUser() {
    const q = email.trim();
    if (!q) return;

    setSearching(true);
    setErr("");
    setPicked(null);
    try {
      // asumsi admin users support q=
      const res = await apiFetch<AdminUsersResponse>(
        `/admin/users${buildQuery({ per_page: 10, q })}`
      );

      const list = parseArray<User>(res);

      // ✅ FE enforce: hanya internal role 1/2 yang muncul di picker
      const internal = list.filter((u) => u.master_role_id === 1 || u.master_role_id === 2);

      setUserResults(internal);
    } catch (e: any) {
      setUserResults([]);
      setErr(e?.message || "Gagal mencari pengguna.");
    } finally {
      setSearching(false);
    }
  }

  const canSave = useMemo(() => {
    if (!picked) return false;
    if (!productId) return false;
    if (scope === "org" && !organizationId) return false;
    return true;
  }, [picked, productId, scope, organizationId]);

  async function onSave() {
    if (!canSave) return;

    setSaving(true);
    setErr("");
    try {
      await apiFetch(`/admin/user-article-reviewers`, {
        method: "POST",
        body: JSON.stringify({
          organization_id: scope === "global" ? null : Number(organizationId),
          product_id: Number(productId),
          reviewer_user_id: picked!.id,
        }),
      });

      setEmail("");
      setPicked(null);
      setUserResults([]);
      setScope("global");
      setOrganizationId("");
      setProductId("");

      await loadAssignments();
    } catch (e: any) {
      setErr(e?.message || "Gagal menyimpan peninjau.");
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(a: ReviewerAssignment) {
    if (
      !window.confirm(
        `Hapus ${a.reviewer_email ?? "pengguna ini"} sebagai peninjau ${a.product_name ?? "produk ini"}? Tindakan ini tidak bisa dibatalkan.`
      )
    )
      return;
    setSaving(true);
    setErr("");
    try {
      await apiFetch(`/admin/user-article-reviewers/${a.id}`, { method: "DELETE" });
      await loadAssignments();
    } catch (e: any) {
      setErr(e?.message || "Gagal menghapus peninjau.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="min-h-screen bg-gradient-to-b from-slate-50 to-white p-6">
      <div className="mx-auto max-w-6xl space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold text-slate-900">Peninjau artikel</h1>
            <div className="text-sm text-slate-600">
              Siapa yang meninjau artikel tiap produk, untuk semua organisasi atau satu organisasi saja.
            </div>
          </div>

          <div className="flex gap-2">
            <Link
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm hover:bg-slate-50"
              href="/admin/user-articles"
            >
              ← Kembali
            </Link>
            <button
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm hover:bg-slate-50"
              onClick={doLogout}
            >
              Keluar
            </button>
          </div>
        </div>

        {err ? (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{err}</div>
        ) : null}

        {/* FORM */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label htmlFor="reviewer-scope" className="text-xs font-semibold text-slate-600">Berlaku untuk</label>
              <select
                id="reviewer-scope"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                value={scope}
                onChange={(e) => {
                  const v = e.target.value as "global" | "org";
                  setScope(v);
                  if (v === "global") setOrganizationId("");
                }}
              >
                <option value="global">Semua organisasi</option>
                <option value="org">Satu organisasi</option>
              </select>
            </div>

            <div>
              <label htmlFor="reviewer-organization" className="text-xs font-semibold text-slate-600">Organisasi</label>
              <select
                id="reviewer-organization"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                value={organizationId}
                onChange={(e) => setOrganizationId(e.target.value)}
                disabled={scope === "global"}
              >
                <option value="">{scope === "global" ? "Semua organisasi" : "Pilih organisasi"}</option>
                {orgs.map((o) => (
                  <option key={o.id} value={String(o.id)}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="reviewer-product" className="text-xs font-semibold text-slate-600">Produk</label>
              <select
                id="reviewer-product"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
              >
                <option value="">Pilih produk</option>
                {products.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="reviewer-email" className="text-xs font-semibold text-slate-600">Email peninjau</label>
              <div className="mt-1 flex gap-2">
                <input
                  id="reviewer-email"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  placeholder="contoh: staf@viriya..."
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setPicked(null);
                  }}
                />
                <button
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm hover:bg-slate-50 disabled:opacity-60"
                  disabled={searching || !email.trim()}
                  onClick={searchUser}
                >
                  {searching ? "Mencari…" : "Cari"}
                </button>
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Hanya staf Viriya dan superadmin yang bisa dipilih.
              </div>
            </div>
          </div>

          {picked ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
              Peninjau terpilih: <b>{picked.email}</b> <span className="text-slate-600">({picked.name ?? "-"})</span>
            </div>
          ) : null}

          {!picked && userResults.length > 0 ? (
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              {userResults.map((u) => (
                <button
                  key={u.id}
                  className="w-full text-left px-4 py-3 text-sm hover:bg-slate-50 border-b last:border-b-0"
                  onClick={() => {
                    setPicked(u);
                    setUserResults([]);
                  }}
                >
                  <div className="font-semibold text-slate-900">{u.email}</div>
                  <div className="text-xs text-slate-600">{u.name ?? "-"}</div>
                </button>
              ))}
            </div>
          ) : null}

          <div className="flex justify-end">
            <button
              className={adminPrimaryBtn}
              disabled={!canSave || saving}
              onClick={onSave}
            >
              {saving ? "Menyimpan…" : "Simpan"}
            </button>
          </div>
        </div>

        {/* LIST */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <div className="flex flex-col md:flex-row md:items-end gap-3 justify-between">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 w-full">
              <div>
                <label htmlFor="reviewer-filter-scope" className="text-xs font-semibold text-slate-600">Saring berlaku untuk</label>
                <select
                  id="reviewer-filter-scope"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  value={scopeFilter}
                  onChange={(e) => setScopeFilter(e.target.value)}
                >
                  <option value="">Semua</option>
                  <option value="global">Semua organisasi</option>
                  <option value="org">Satu organisasi</option>
                </select>
              </div>

              <div>
                <label htmlFor="reviewer-filter-product" className="text-xs font-semibold text-slate-600">Saring produk</label>
                <select
                  id="reviewer-filter-product"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  value={productFilter}
                  onChange={(e) => setProductFilter(e.target.value)}
                >
                  <option value="">Semua</option>
                  {products.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="reviewer-filter-org" className="text-xs font-semibold text-slate-600">Saring organisasi</label>
                <select
                  id="reviewer-filter-org"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  value={orgFilter}
                  onChange={(e) => setOrgFilter(e.target.value)}
                >
                  <option value="">Semua</option>
                  {orgs.map((o) => (
                    <option key={o.id} value={String(o.id)}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm hover:bg-slate-50"
                onClick={() => loadAssignments().catch(() => {})}
              >
                Muat ulang
              </button>
            </div>
          </div>

          <div className="overflow-auto rounded-xl border border-slate-200">
            <table className="min-w-[980px] w-full text-sm">
              <thead className="bg-slate-50">
                <tr className="text-left text-slate-600">
                  <th className="px-4 py-3">Berlaku untuk</th>
                  <th className="px-4 py-3">Organisasi</th>
                  <th className="px-4 py-3">Produk</th>
                  <th className="px-4 py-3">Peninjau</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td className="px-4 py-6 text-slate-500" colSpan={5}>
                      Memuat…
                    </td>
                  </tr>
                ) : assignments.length === 0 ? (
                  <tr>
                    <td className="px-4 py-6 text-slate-500" colSpan={5}>
                      Belum ada peninjau.
                    </td>
                  </tr>
                ) : (
                  assignments.map((a) => (
                    <tr key={a.id} className="border-t border-slate-100">
                      <td className="px-4 py-3">
                        {a.organization_id ? (
                          <span className="inline-flex rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
                            Satu organisasi
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                            Semua organisasi
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {a.organization_name ?? "-"}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {a.product_name ?? "-"}
                      </td>
                      <td className="px-4 py-3 text-slate-900 font-medium">
                        {a.reviewer_email ?? "-"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs text-red-700 hover:bg-red-50 disabled:opacity-60"
                          disabled={saving}
                          aria-label={`Hapus ${a.reviewer_email ?? "peninjau"}`}
                          onClick={() => onDelete(a)}
                        >
                          Hapus
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </main>
  );
}
