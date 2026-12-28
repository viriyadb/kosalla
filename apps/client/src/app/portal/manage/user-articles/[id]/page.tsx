"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import PageTitle from "@/components/portal/PageTitle";
import { apiFetch } from "@/lib/api";
import { articleStatusLabel } from "@/lib/article-status";
import { useClientSession } from "@/hooks/useClientSession";

const SECONDARY = "inline-flex min-h-11 items-center justify-center rounded-[10px] border border-[var(--k-petrol)] bg-white px-4 text-sm font-semibold text-[var(--k-petrol)] hover:bg-[var(--k-petrol-2)] disabled:opacity-60";
const PRIMARY = "inline-flex min-h-11 items-center justify-center rounded-[10px] bg-[var(--k-petrol)] px-[18px] text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60";

type Row = {
  id: number;
  title: string;
  content?: string | null;
  status?: string | null;
  author_email?: string | null;
  author?: { email?: string | null } | null;
};

export default function ManageUserArticleDetailPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const id = Number(params.id);

  const { perms, user } = useClientSession();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [row, setRow] = useState<Row | null>(null);

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);

  const isAuthor = useMemo(() => {
    const my = (user?.email ?? "").toLowerCase();
    const au = (row?.author_email ?? row?.author?.email ?? "").toLowerCase();
    return Boolean(my && au && my === au);
  }, [user?.email, row?.author_email, row?.author?.email]);

  const canEditDraft = perms.canCreate && isAuthor && (row?.status === "draft" || !row?.status);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const json = await apiFetch<Row>(`/portal/user-articles/${id}`);
      setRow(json);
      setTitle(json?.title ?? "");
      setContent(json?.content ?? "");
    } catch (e: any) {
      setError(e?.message ?? "Gagal memuat artikel.");
    } finally {
      setLoading(false);
    }
  }

  async function save() {
    if (!canEditDraft) return;
    if (!title.trim()) return alert("Judul wajib diisi.");
    if (!content.trim()) return alert("Isi artikel wajib diisi.");

    setSaving(true);
    try {
      await apiFetch(`/portal/user-articles/${id}`, {
        method: "PUT",
        body: JSON.stringify({ title: title.trim(), content }),
      });
      await load();
    } catch (e: any) {
      alert(e?.message ?? "Gagal menyimpan artikel.");
    } finally {
      setSaving(false);
    }
  }

  async function submitReview() {
    if (!perms.canCreate || perms.canPublish) return;
    if (!confirm("Ajukan artikel ini untuk ditinjau?")) return;
    try {
      await apiFetch(`/portal/user-articles/${id}/submit-review`, { method: "POST" });
      await load();
    } catch (e: any) {
      alert(e?.message ?? "Gagal mengajukan tinjauan.");
    }
  }

  async function publish() {
    if (!perms.canPublish) return;
    if (!confirm("Terbitkan artikel ini?")) return;
    try {
      await apiFetch(`/portal/user-articles/${id}/publish`, { method: "POST" });
      await load();
    } catch (e: any) {
      alert(e?.message ?? "Gagal menerbitkan artikel.");
    }
  }

  useEffect(() => {
    if (!Number.isFinite(id)) return;
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  return (
    <div>
      <div className="max-w-3xl space-y-4">
        <PageTitle
          title="Detail artikel"
          subtitle={`Status: ${articleStatusLabel(row?.status)}`}
          action={
            <div className="flex flex-wrap gap-2">
              <button type="button" className={SECONDARY} onClick={() => router.push("/portal/manage/user-articles")} disabled={saving}>
                Kembali
              </button>

              {canEditDraft && (
                <button type="button" className={PRIMARY} onClick={save} disabled={saving}>
                  {saving ? "Menyimpan…" : "Simpan"}
                </button>
              )}

              {perms.canCreate && !perms.canPublish && (row?.status === "draft" || !row?.status) && (
                <button type="button" className={SECONDARY} onClick={submitReview}>
                  Ajukan tinjauan
                </button>
              )}

              {perms.canPublish && (row?.status === "draft" || row?.status === "review") && (
                <button type="button" className={PRIMARY} onClick={publish}>
                  Terbitkan
                </button>
              )}
            </div>
          }
        />

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="rounded-xl border bg-white p-6 text-sm text-slate-600">Memuat…</div>
        ) : !row ? (
          <div className="rounded-xl border bg-white p-6 text-sm text-slate-600">Data tidak ditemukan atau sudah dihapus.</div>
        ) : (
          <div className="rounded-xl border bg-white p-5 shadow-sm space-y-3">
            <div>
              <label htmlFor="ua-title" className="text-sm font-medium text-slate-700">Judul</label>
              <input
                id="ua-title"
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm disabled:bg-slate-50"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={!canEditDraft}
              />
            </div>

            <div>
              <label htmlFor="ua-content" className="text-sm font-medium text-slate-700">Isi</label>
              <textarea
                id="ua-content"
                className="mt-1 w-full min-h-[320px] rounded-lg border px-3 py-2 text-sm disabled:bg-slate-50"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                disabled={!canEditDraft}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
