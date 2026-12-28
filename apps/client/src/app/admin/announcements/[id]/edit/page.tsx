"use client";

import React, { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { fetchAllPages } from "@/lib/fetch-all-pages";
import RichTextEditor from "@/components/portal/RichTextEditor";
import { PageHead, Field, adminInput, adminPrimaryBtn, adminGhostBtn } from "@/components/admin/ui";
import { cn } from "@/lib/utils";

type Product = { id: number; name: string };

type Announcement = {
  id: number;
  scope: "global" | "product";
  product_id: number | null;
  title: string;
  body_html: string;
  starts_at: string | null;
  ends_at: string | null;
  published_at: string | null;
};

function toDatetimeLocal(v: string | null) {
  if (!v) return "";
  const d = new Date(v);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function AdminEditAnnouncementPage() {
  const router = useRouter();
  const params = useParams();
  const id = String((params as any).id);

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  const [productId, setProductId] = useState<number | "">("");
  const [title, setTitle] = useState("");
  const [bodyHtml, setBodyHtml] = useState("<p></p>");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");

  async function loadAll() {
    setLoading(true);
    setLoadFailed(false);
    setErr("");
    try {
      const [allProducts, annJson] = await Promise.all([
        fetchAllPages<Product>("/admin/master-products"),
        apiFetch<Announcement>(`/admin/announcements/${id}`),
      ]);

      setProducts(allProducts);

      setTitle(annJson.title || "");
      setBodyHtml(annJson.body_html || "<p></p>");
      setProductId(annJson.scope === "global" ? "" : (annJson.product_id ?? ""));
      setStartsAt(toDatetimeLocal(annJson.starts_at));
      setEndsAt(toDatetimeLocal(annJson.ends_at));
    } catch (e: any) {
      setErr(e?.message || "Gagal memuat pengumuman.");
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function onSave() {
    setErr("");
    if (!title.trim()) return setErr("Judul wajib diisi.");
    if (!bodyHtml || bodyHtml.trim() === "<p></p>") return setErr("Isi pengumuman wajib diisi.");

    const payload: any = {
      title: title.trim(),
      body_html: bodyHtml,
    };

    if (productId === "") {
      payload.scope = "global";
    } else {
      payload.scope = "product";
      payload.product_id = productId;
    }

    payload.starts_at = startsAt || null;
    payload.ends_at = endsAt || null;

    setSaving(true);
    try {
      await apiFetch(`/admin/announcements/${id}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      router.push("/admin/announcements");
    } catch (e: any) {
      setErr(e?.message || "Gagal menyimpan pengumuman.");
    } finally {
      setSaving(false);
    }
  }

  async function onDelete() {
    if (!window.confirm(`Hapus ${title.trim() || "pengumuman ini"}? Tindakan ini tidak bisa dibatalkan.`)) return;
    setErr("");
    try {
      await apiFetch(`/admin/announcements/${id}`, { method: "DELETE" });
      router.push("/admin/announcements");
    } catch (e: any) {
      setErr(e?.message || "Gagal menghapus pengumuman.");
    }
  }

  return (
    <div className="max-w-4xl space-y-6">
      <PageHead
        title="Ubah pengumuman"
        action={
          <button type="button" className={adminGhostBtn} onClick={() => router.push("/admin/announcements")}>
            Kembali
          </button>
        }
      />

      <p className="text-sm text-[var(--k-muted)]">
        Pengumuman hanya muncul untuk customer yang kontraknya aktif. Staf Viriya tidak melihatnya.
      </p>

      {loading ? (
        <p className="py-8 text-center text-sm text-[var(--k-muted)]">Memuat…</p>
      ) : loadFailed ? (
        <div className="flex flex-col items-start gap-3">
          <div role="alert" className="w-full rounded-[10px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {err}
          </div>
          <button type="button" className={adminGhostBtn} onClick={loadAll}>
            Muat ulang
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          <Field label="Untuk siapa" htmlFor="announcement-product">
            <select
              id="announcement-product"
              className={adminInput}
              value={productId === "" ? "" : String(productId)}
              onChange={(e) => setProductId(e.target.value ? Number(e.target.value) : "")}
            >
              <option value="">Semua customer</option>
              <optgroup label="Customer produk tertentu">
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </optgroup>
            </select>
          </Field>

          <Field label="Judul" htmlFor="announcement-title">
            <input
              id="announcement-title"
              className={adminInput}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Misalnya: Pemeliharaan server Sabtu malam"
            />
          </Field>

          <div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field label="Mulai tampil" htmlFor="announcement-starts-at">
                <input
                  id="announcement-starts-at"
                  type="datetime-local"
                  className={adminInput}
                  value={startsAt}
                  onChange={(e) => setStartsAt(e.target.value)}
                />
              </Field>
              <Field label="Berakhir" htmlFor="announcement-ends-at">
                <input
                  id="announcement-ends-at"
                  type="datetime-local"
                  className={adminInput}
                  value={endsAt}
                  onChange={(e) => setEndsAt(e.target.value)}
                />
              </Field>
            </div>
            <p className="mt-2 text-sm text-[var(--k-muted)]">
              Tampil mulai pukul 07.00 WIB pada tanggal mulai sampai pukul 06.59 WIB sehari setelah tanggal berakhir. Bila hanya
              tanggal mulai yang diisi, pengumuman berakhir 7 hari setelahnya. Bila keduanya kosong, pengumuman tampil terus.
            </p>
          </div>

          <div role="group" aria-labelledby="announcement-body-label">
            <span id="announcement-body-label" className="mb-1.5 block text-sm font-semibold text-[var(--k-ink)]">
              Isi
            </span>
            <div className="rounded-[10px] border border-[var(--k-line)] bg-white p-2">
              <RichTextEditor value={bodyHtml} onChange={setBodyHtml} />
            </div>
          </div>

          {err ? (
            <div role="alert" className="rounded-[10px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {err}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              className={cn(adminGhostBtn, "border-[var(--k-line)] text-[var(--k-signal)] hover:bg-red-50")}
              onClick={onDelete}
            >
              Hapus
            </button>
            <button type="button" className={adminPrimaryBtn} onClick={onSave} disabled={saving}>
              {saving ? "Menyimpan…" : "Simpan"}
            </button>
          </div>

          <section className="rounded-[10px] border border-[var(--k-line)] bg-white p-4">
            <h2 className="mb-2 text-sm font-semibold text-[var(--k-muted)]">Pratinjau</h2>
            <div className="kb-content" dangerouslySetInnerHTML={{ __html: bodyHtml }} />
          </section>
        </div>
      )}
    </div>
  );
}
