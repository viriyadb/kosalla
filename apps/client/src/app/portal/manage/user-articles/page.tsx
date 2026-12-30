"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "@/components/NavLink";
import { useRouter } from "next/navigation";
import PageTitle from "@/components/portal/PageTitle";
import { apiFetch } from "@/lib/api";
import { articleStatusLabel } from "@/lib/article-status";
import { useClientSession } from "@/hooks/useClientSession";

type UserArticle = {
  id: number;
  title: string;
  status?: string | null;
  product_name?: string | null;
  organization_name?: string | null;
  author_email?: string | null;
  author?: { email?: string | null } | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type Paginated<T> = {
  data: T[];
  current_page?: number;
  per_page?: number;
  total?: number;
};

function fmtDate(iso?: string | null) {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}

const SECONDARY = "inline-flex min-h-11 items-center justify-center rounded-[10px] border border-[var(--k-petrol)] bg-white px-4 text-sm font-semibold text-[var(--k-petrol)] hover:bg-[var(--k-petrol-2)] disabled:opacity-60";
const PRIMARY = "inline-flex min-h-11 items-center justify-center rounded-[10px] bg-[var(--k-petrol)] px-[18px] text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60";

export default function ManageUserArticlesPage() {
  const router = useRouter();
  const { loading: sessLoading, perms } = useClientSession();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [rows, setRows] = useState<UserArticle[]>([]);

  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams();
      qs.set("per_page", "20");
      if (q.trim()) qs.set("q", q.trim());
      if (status !== "all") qs.set("status", status);

      const json = await apiFetch<Paginated<UserArticle>>(`/portal/user-articles?${qs.toString()}`);
      setRows(json?.data ?? []);
    } catch (e: any) {
      setError(e?.message ?? "Gagal memuat artikel.");
    } finally {
      setLoading(false);
    }
  }

  async function publish(id: number) {
    if (!perms.canPublish) return;
    if (!confirm("Terbitkan artikel ini?")) return;
    try {
      await apiFetch(`/portal/user-articles/${id}/publish`, { method: "POST" });
      await load();
    } catch (e: any) {
      alert(e?.message ?? "Gagal menerbitkan artikel.");
    }
  }

  // Submit review hanya untuk creator yang TIDAK punya publish right
  async function submitReview(id: number) {
    if (!perms.canCreate || perms.canPublish) return;
    if (!confirm("Ajukan artikel ini untuk ditinjau?")) return;
    try {
      await apiFetch(`/portal/user-articles/${id}/submit-review`, { method: "POST" });
      await load();
    } catch (e: any) {
      alert(e?.message ?? "Gagal mengajukan tinjauan.");
    }
  }

  useEffect(() => {
    if (sessLoading) return;
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessLoading]);

  const filtered = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (!qq) return true;
      const author = (r.author_email ?? r.author?.email ?? "").toLowerCase();
      return r.title?.toLowerCase().includes(qq) || author.includes(qq) || String(r.id).includes(qq);
    });
  }, [rows, q]);

  return (
    <div>
      <div className="max-w-[1040px] space-y-5">
        <PageTitle
          title="Artikel pengguna"
          subtitle="Daftar artikel beserta penulisnya."
          action={
            <div className="flex flex-wrap gap-2">
              {perms.canReview && (
                <Link href="/portal/manage/user-articles/reviewer" className={SECONDARY}>
                  Antrean tinjauan
                </Link>
              )}

              {perms.canCreate && (
                <button type="button" className={PRIMARY} onClick={() => router.push("/portal/manage/user-articles/new")}>
                  Tulis artikel
                </button>
              )}
            </div>
          }
        />

        <div className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="flex flex-col gap-2 md:flex-row md:items-center md:flex-wrap">
            <input
              className="w-full md:w-[320px] rounded-lg border px-3 py-2 text-sm"
              aria-label="Cari judul atau email penulis"
              placeholder="Cari judul atau email penulis"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />

            <select
              className="w-full md:w-[180px] rounded-lg border px-3 py-2 text-sm bg-white"
              aria-label="Status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="all">Semua status</option>
              <option value="draft">Draf</option>
              <option value="review">Menunggu tinjauan</option>
              <option value="published">Terbit</option>
            </select>

            <button
              className="rounded-lg border bg-white px-3 py-2 text-sm hover:bg-slate-50"
              onClick={load}
              disabled={loading}
            >
              Muat ulang
            </button>
          </div>
        </div>

        <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
          <div className="border-b px-4 py-3 text-sm font-semibold">
            {filtered.length} artikel
          </div>

          {error && (
            <div className="p-4 text-sm text-red-700 bg-red-50 border-b border-red-200">
              {error}
            </div>
          )}

          {loading ? (
            <div className="p-6 text-sm text-slate-600">Memuat…</div>
          ) : filtered.length === 0 ? (
            <div className="p-6 text-sm text-slate-600">Belum ada artikel.</div>
          ) : (
            <div className="w-full overflow-auto">
              <table className="min-w-[980px] w-full text-sm">
                <thead className="bg-slate-50 text-slate-700">
                  <tr>
                    <th className="text-left px-4 py-3">Judul</th>
                    <th className="text-left px-4 py-3">Status</th>
                    <th className="text-left px-4 py-3">Penulis</th>
                    <th className="text-left px-4 py-3">Diperbarui</th>
                    <th className="text-right px-4 py-3">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((r) => (
                    <tr key={r.id} className="border-t hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium">{r.title}</td>
                      <td className="px-4 py-3">
                        <span className="inline-flex rounded-full border px-2 py-0.5 text-xs">
                          {articleStatusLabel(r.status)}
                        </span>
                      </td>
                      <td className="px-4 py-3">{r.author_email ?? r.author?.email ?? "-"}</td>
                      <td className="px-4 py-3">{fmtDate(r.updated_at ?? r.created_at)}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-2">
                          <Link
                            href={`/portal/manage/user-articles/${r.id}`}
                            className="rounded-lg border bg-white px-3 py-1.5 text-xs hover:bg-slate-50"
                          >
                            Lihat
                          </Link>

                          {/* Submit Review: hanya can_create true & can_publish false */}
                          {perms.canCreate && !perms.canPublish && (r.status === "draft" || !r.status) && (
                            <button
                              className="rounded-lg border bg-white px-3 py-1.5 text-xs hover:bg-slate-50"
                              onClick={() => submitReview(r.id)}
                            >
                              Ajukan tinjauan
                            </button>
                          )}

                          {/* Publish: hanya can_publish */}
                          {perms.canPublish && (r.status === "draft" || r.status === "review") && (
                            <button
                              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs text-white hover:bg-slate-800"
                              onClick={() => publish(r.id)}
                            >
                              Terbitkan
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
