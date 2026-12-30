"use client";

import React, { useState } from "react";
import Link from "@/components/NavLink";
import { useRouter } from "next/navigation";
import PageTitle from "@/components/portal/PageTitle";
import { apiFetch } from "@/lib/api";
import { useClientSession } from "@/hooks/useClientSession";

const SECONDARY = "inline-flex min-h-11 items-center justify-center rounded-[10px] border border-[var(--k-petrol)] bg-white px-4 text-sm font-semibold text-[var(--k-petrol)] hover:bg-[var(--k-petrol-2)] disabled:opacity-60";
const PRIMARY = "inline-flex min-h-11 items-center justify-center rounded-[10px] bg-[var(--k-petrol)] px-[18px] text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60";

export default function NewManageUserArticlePage() {
  const router = useRouter();
  const { perms } = useClientSession();

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);

  if (!perms.canCreate) {
    return (
      <div>
        <div className="max-w-3xl rounded-xl border bg-white p-6">
          <h1 className="text-lg font-semibold">Anda tidak punya akses ke halaman ini</h1>
          <p className="mt-2 text-sm text-slate-600">Anda belum diberi izin menulis artikel. Hubungi admin Kosalla kalau perlu.</p>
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

  async function save() {
    if (!title.trim()) return alert("Judul wajib diisi.");
    if (!content.trim()) return alert("Isi artikel wajib diisi.");

    setSaving(true);
    try {
      const json: any = await apiFetch(`/portal/user-articles`, {
        method: "POST",
        body: JSON.stringify({ title: title.trim(), content }),
      });

      const id = json?.id ?? json?.data?.id;
      if (!id) {
        router.push("/portal/manage/user-articles");
        return;
      }
      router.push(`/portal/manage/user-articles/${id}`);
    } catch (e: any) {
      alert(e?.message ?? "Gagal menyimpan artikel.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="max-w-3xl space-y-4">
        <PageTitle
          title="Tulis artikel"
          subtitle="Simpan sebagai draf dulu, lalu ajukan atau terbitkan dari halaman artikelnya."
          action={
            <div className="flex flex-wrap gap-2">
              <button type="button" className={SECONDARY} onClick={() => router.push("/portal/manage/user-articles")} disabled={saving}>
                Kembali
              </button>
              <button type="button" className={PRIMARY} onClick={save} disabled={saving}>
                {saving ? "Menyimpan…" : "Simpan draf"}
              </button>
            </div>
          }
        />

        <div className="rounded-xl border bg-white p-5 shadow-sm space-y-3">
          <div>
            <label htmlFor="uan-title" className="text-sm font-medium text-slate-700">Judul</label>
            <input
              id="uan-title"
              className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="uan-content" className="text-sm font-medium text-slate-700">Isi</label>
            <textarea
              id="uan-content"
              className="mt-1 w-full min-h-[300px] rounded-lg border px-3 py-2 text-sm"
              value={content}
              onChange={(e) => setContent(e.target.value)}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
