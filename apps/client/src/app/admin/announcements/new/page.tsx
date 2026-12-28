"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { fetchAllPages } from "@/lib/fetch-all-pages";
import RichTextEditor from "@/components/portal/RichTextEditor";
import { PageHead, Field, adminInput, adminPrimaryBtn, adminGhostBtn } from "@/components/admin/ui";

type Product = { id: number; name: string };

type CreateAnnouncementPayload = {
  title: string;
  body_html: string;
  scope: "global" | "product";
  product_id?: number;
  starts_at?: string; // YYYY-MM-DD
  ends_at?: string; // YYYY-MM-DD
};

export default function AdminCreateAnnouncementPage() {
  const router = useRouter();

  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);

  const [productId, setProductId] = useState<number | "">("");
  const [title, setTitle] = useState("");
  const [bodyHtml, setBodyHtml] = useState("<p></p>");

  const [startsAt, setStartsAt] = useState<string>(""); // YYYY-MM-DD
  const [endsAt, setEndsAt] = useState<string>(""); // YYYY-MM-DD

  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    let alive = true;

    async function init() {
      setLoadingProducts(true);
      try {
        const rows = await fetchAllPages<Product>("/admin/master-products");
        if (alive) setProducts(rows);
      } catch {
        if (alive) setErr("Daftar produk belum bisa dimuat. Muat ulang halaman ini untuk memilih produk.");
      } finally {
        if (alive) setLoadingProducts(false);
      }
    }

    init();
    return () => {
      alive = false;
    };
  }, []);

  async function onSubmit() {
    setErr("");

    const t = title.trim();
    if (!t) return setErr("Judul wajib diisi.");
    if (!bodyHtml || bodyHtml.trim() === "<p></p>") return setErr("Isi pengumuman wajib diisi.");

    if (startsAt && endsAt && endsAt < startsAt) {
      return setErr("Tanggal berakhir tidak boleh sebelum tanggal mulai.");
    }

    const payload: CreateAnnouncementPayload = {
      title: t,
      body_html: bodyHtml,
      scope: productId === "" ? "global" : "product",
      ...(productId === "" ? {} : { product_id: productId }),
      ...(startsAt ? { starts_at: startsAt } : {}),
      ...(endsAt ? { ends_at: endsAt } : {}),
    };

    setSaving(true);
    try {
      await apiFetch<{ id: number }>("/admin/announcements", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      router.push("/admin/announcements");
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Gagal menyimpan pengumuman.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-4xl space-y-6">
      <PageHead
        title="Buat pengumuman"
        subtitle="Langsung diterbitkan setelah disimpan."
        action={
          <button type="button" className={adminGhostBtn} onClick={() => router.push("/admin/announcements")}>
            Kembali
          </button>
        }
      />

      <p className="text-sm text-[var(--k-muted)]">
        Pengumuman hanya muncul untuk customer yang kontraknya aktif. Staf Viriya tidak melihatnya.
      </p>

      <div className="space-y-5">
        <Field label="Untuk siapa" htmlFor="announcement-product">
          <select
            id="announcement-product"
            className={adminInput}
            value={productId === "" ? "" : String(productId)}
            onChange={(e) => setProductId(e.target.value ? Number(e.target.value) : "")}
            disabled={loadingProducts}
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
                type="date"
                className={adminInput}
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
              />
            </Field>
            <Field label="Berakhir" htmlFor="announcement-ends-at">
              <input
                id="announcement-ends-at"
                type="date"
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

        <div className="flex justify-end">
          <button type="button" className={adminPrimaryBtn} onClick={onSubmit} disabled={saving}>
            {saving ? "Menyimpan…" : "Terbitkan"}
          </button>
        </div>
      </div>
    </div>
  );
}
