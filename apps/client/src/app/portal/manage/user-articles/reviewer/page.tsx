"use client";

import React, { useEffect, useState } from "react";
import Link from "@/components/NavLink";
import PageTitle from "@/components/portal/PageTitle";
import { apiFetch } from "@/lib/api";
import { useClientSession } from "@/hooks/useClientSession";

type Row = {
  id: number;
  title: string;
  author_email?: string | null;
  updated_at?: string | null;
};

type Paginated<T> = { data: T[] };

function fmtDate(iso?: string | null) {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}

const SECONDARY = "inline-flex min-h-11 items-center justify-center rounded-[10px] border border-[var(--k-petrol)] bg-white px-4 text-sm font-semibold text-[var(--k-petrol)] hover:bg-[var(--k-petrol-2)] disabled:opacity-60";

const ENDPOINTS = {
  queue: [
    "/portal/user-articles/reviewer-queue",
    "/portal/user-articles/reviewer/queue",
  ],
  approve: (id: number) => [
    `/portal/user-articles/${id}/approve`,
    `/portal/user-articles/${id}/review/approve`,
  ],
  reject: (id: number) => [
    `/portal/user-articles/${id}/reject`,
    `/portal/user-articles/${id}/review/reject`,
  ],
};

async function apiFetchFirst<T>(paths: string[], options?: RequestInit) {
  let lastErr: any = null;
  for (const p of paths) {
    try {
      return await apiFetch<T>(p, options);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr ?? new Error("Permintaan gagal. Coba lagi.");
}

export default function ReviewerQueuePage() {
  const { perms } = useClientSession();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [rows, setRows] = useState<Row[]>([]);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const json = await apiFetchFirst<Paginated<Row>>(ENDPOINTS.queue, { method: "GET" });
      setRows(json?.data ?? []);
    } catch (e: any) {
      setError(e?.message ?? "Gagal memuat antrean tinjauan.");
    } finally {
      setLoading(false);
    }
  }

  async function approve(id: number) {
    if (!confirm("Setujui artikel ini?")) return;
    try {
      await apiFetchFirst(ENDPOINTS.approve(id), { method: "POST" });
      await load();
    } catch (e: any) {
      alert(e?.message ?? "Gagal menyetujui artikel.");
    }
  }

  async function reject(id: number) {
    if (!confirm("Tolak artikel ini?")) return;
    try {
      await apiFetchFirst(ENDPOINTS.reject(id), { method: "POST" });
      await load();
    } catch (e: any) {
      alert(e?.message ?? "Gagal menolak artikel.");
    }
  }

  useEffect(() => {
    if (!perms.canReview) return;
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [perms.canReview]);

  if (!perms.canReview) {
    return (
      <div>
        <div className="max-w-3xl rounded-xl border bg-white p-6">
          <h1 className="text-lg font-semibold">Anda tidak punya akses ke halaman ini</h1>
          <p className="mt-2 text-sm text-slate-600">Halaman ini hanya untuk peninjau artikel.</p>
          <Link
            href="/portal/manage/user-articles"
            className="mt-4 inline-flex rounded-lg border bg-white px-3 py-2 text-sm hover:bg-slate-50"
          >
            Kembali
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="max-w-[1040px] space-y-5">
        <PageTitle
          title="Antrean tinjauan"
          subtitle="Artikel yang menunggu Anda setujui atau tolak."
          action={
            <div className="flex flex-wrap gap-2">
              <Link href="/portal/manage/user-articles" className={SECONDARY}>
                Kembali
              </Link>
              <button type="button" className={SECONDARY} onClick={load}>
                Muat ulang
              </button>
            </div>
          }
        />

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
          <div className="border-b px-4 py-3 text-sm font-semibold">
            {rows.length} artikel menunggu tinjauan
          </div>

          {loading ? (
            <div className="p-6 text-sm text-slate-600">Memuat…</div>
          ) : rows.length === 0 ? (
            <div className="p-6 text-sm text-slate-600">Tidak ada artikel yang menunggu tinjauan.</div>
          ) : (
            <div className="w-full overflow-auto">
              <table className="min-w-[980px] w-full text-sm">
                <thead className="bg-slate-50 text-slate-700">
                  <tr>
                    <th className="text-left px-4 py-3">Judul</th>
                    <th className="text-left px-4 py-3">Penulis</th>
                    <th className="text-left px-4 py-3">Diperbarui</th>
                    <th className="text-right px-4 py-3">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-t hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium">{r.title}</td>
                      <td className="px-4 py-3">{r.author_email ?? "-"}</td>
                      <td className="px-4 py-3">{fmtDate(r.updated_at)}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex gap-2">
                          <Link
                            href={`/portal/manage/user-articles/${r.id}`}
                            className="rounded-lg border bg-white px-3 py-1.5 text-xs hover:bg-slate-50"
                          >
                            Lihat
                          </Link>
                          <button
                            className="rounded-lg border bg-white px-3 py-1.5 text-xs hover:bg-slate-50"
                            onClick={() => reject(r.id)}
                          >
                            Tolak
                          </button>
                          <button
                            className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs text-white hover:bg-slate-800"
                            onClick={() => approve(r.id)}
                          >
                            Setujui
                          </button>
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
