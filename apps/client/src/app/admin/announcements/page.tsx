"use client";

import { LIST_SURFACE } from "@/lib/surface";
import React, { useEffect, useMemo, useState } from "react";
import Link from "@/components/NavLink";
import { useRouter, useSearchParams } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { fetchAllPages } from "@/lib/fetch-all-pages";
import { PageHead, Field, adminInput, adminPrimaryBtn, adminGhostBtn } from "@/components/admin/ui";
import { cn } from "@/lib/utils";

type Product = { id: number; name: string };
type Paginated<T> = {
  data: T[];
  current_page: number;
  per_page: number;
  total: number;
  last_page: number;
};

type Announcement = {
  id: number;
  scope: "global" | "product";
  product_id: number | null;
  product_name?: string | null;
  title: string;
  body_html?: string;
  status: string; // tetap ada di DB, tapi selalu published
  starts_at: string | null;
  ends_at: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

function fmtDayDate(ts?: string | null) {
  if (!ts) return "-";
  const d = new Date(ts);
  // Bahasa Indonesia: "Jumat, 13 Februari 2026"
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(d);
}

/** "24 Des 2026": tanggal saja, karena server selalu memakai awal dan akhir hari. */
function fmtDate(ts: string | null) {
  if (!ts) return "-";
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" }).format(new Date(ts));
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

export default function AdminAnnouncementsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);

  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState<number>(Number(searchParams.get("page") || "1"));
  const [perPage, setPerPage] = useState<number>(Number(searchParams.get("per_page") || "20"));
  const [q, setQ] = useState<string>(searchParams.get("q") || "");
  const [scope, setScope] = useState<string>(searchParams.get("scope") || "");
  const [productId, setProductId] = useState<string>(searchParams.get("product_id") || "");

  const [data, setData] = useState<Paginated<Announcement> | null>(null);
  const [err, setErr] = useState<string>("");

  const queryString = useMemo(() => {
    return buildQuery({ page, per_page: perPage, q, scope, product_id: productId });
  }, [page, perPage, q, scope, productId]);

  async function loadProducts() {
    setLoadingProducts(true);
    try {
      setProducts(await fetchAllPages<Product>("/admin/master-products"));
    } finally {
      setLoadingProducts(false);
    }
  }

  async function load() {
    setLoading(true);
    setErr("");
    try {
      const json = await apiFetch<Paginated<Announcement>>(`/admin/announcements${queryString}`);
      setData(json);
      // sync url
      router.replace(`/admin/announcements${queryString}`);
    } catch (e: any) {
      setErr(e?.message || "Gagal memuat pengumuman.");
      setData(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadProducts().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    load().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryString]);

  const canPrev = (data?.current_page ?? 1) > 1;
  const canNext = (data?.current_page ?? 1) < (data?.last_page ?? 1);

  async function onDelete(a: Announcement) {
    if (!window.confirm(`Hapus ${a.title}? Tindakan ini tidak bisa dibatalkan.`)) return;
    setErr("");
    try {
      await apiFetch(`/admin/announcements/${a.id}`, { method: "DELETE" });
      await load();
    } catch (e: any) {
      setErr(e?.message || "Gagal menghapus pengumuman.");
    }
  }

  const rows = data?.data ?? [];
  const filtered = !!q || !!scope || !!productId;

  return (
    <div className="space-y-6">
      <PageHead
        title="Pengumuman"
        subtitle="Pemberitahuan yang muncul saat customer membuka portal."
        action={
          <Link className={adminPrimaryBtn} href="/admin/announcements/new">
            Buat pengumuman
          </Link>
        }
      />

      {err ? (
        <div role="alert" className="rounded-[10px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {err}
        </div>
      ) : null}

      {/* Saringan */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-end">
        <Field label="Cari" htmlFor="announcement-search">
          <input
            id="announcement-search"
            className={adminInput}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Judul atau isi pengumuman"
          />
        </Field>

        <Field label="Untuk siapa" htmlFor="announcement-scope">
          <select id="announcement-scope" className={adminInput} value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="">Semua pengumuman</option>
            <option value="global">Semua customer</option>
            <option value="product">Customer produk tertentu</option>
          </select>
        </Field>

        <Field label="Produk" htmlFor="announcement-product">
          <select
            id="announcement-product"
            className={adminInput}
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
            disabled={loadingProducts}
          >
            <option value="">Semua produk</option>
            {products.map((p) => (
              <option key={p.id} value={String(p.id)}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>

        <button
          type="button"
          className={adminGhostBtn}
          onClick={() => {
            setPage(1);
            load().catch(() => {});
          }}
        >
          Muat ulang
        </button>
      </div>

      {/* Daftar */}
      <div className={LIST_SURFACE}>
        {loading || rows.length === 0 ? (
          <p className="border-b border-[var(--k-line)] py-8 text-center text-sm text-[var(--k-muted)]">
            {loading
              ? "Memuat…"
              : !data
              ? "Daftar pengumuman belum bisa ditampilkan."
              : filtered
              ? "Tidak ada pengumuman yang cocok dengan saringan ini."
              : "Belum ada pengumuman. Buat pengumuman pertama."}
          </p>
        ) : (
          <ul>
            {rows.map((a) => (
              <li
                key={a.id}
                className="flex flex-col gap-3 border-b border-[var(--k-line)] py-4 lg:flex-row lg:items-center lg:gap-5"
              >
                <div className="min-w-0 lg:flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 break-words text-[15px] font-bold text-[var(--k-ink)]">{a.title}</span>
                    <span
                      className={cn(
                        "inline-block rounded-full px-3 py-1 text-[13px] font-bold",
                        a.scope === "global" ? "bg-slate-100 text-slate-700" : "bg-[var(--k-petrol-2)] text-[var(--k-petrol)]"
                      )}
                    >
                      {a.scope === "global" ? "Semua customer" : a.product_name || "Produk tidak ditemukan"}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-[var(--k-muted)]">{`Diterbitkan ${fmtDayDate(a.published_at || a.created_at)}`}</p>
                </div>
                <dl className="flex gap-6 text-sm">
                  <div className="w-28">
                    <dt className="text-[var(--k-muted)]">Mulai</dt>
                    <dd className="text-[var(--k-ink)]">{fmtDate(a.starts_at)}</dd>
                  </div>
                  <div className="w-28">
                    <dt className="text-[var(--k-muted)]">Berakhir</dt>
                    <dd className="text-[var(--k-ink)]">{fmtDate(a.ends_at)}</dd>
                  </div>
                </dl>
                <div className="flex flex-wrap gap-2">
                  <Link className={adminGhostBtn} href={`/admin/announcements/${a.id}/edit`} aria-label={`Ubah ${a.title}`}>
                    Ubah
                  </Link>
                  <button
                    type="button"
                    className={cn(adminGhostBtn, "border-[var(--k-line)] text-[var(--k-signal)] hover:bg-red-50")}
                    aria-label={`Hapus ${a.title}`}
                    onClick={() => onDelete(a)}
                  >
                    Hapus
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {data ? (
        <div className="flex flex-col justify-between gap-3 text-sm text-[var(--k-muted)] md:flex-row md:items-center">
          <p>{`Halaman ${data.current_page} dari ${data.last_page} · ${data.total} pengumuman`}</p>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="announcements-per-page">Baris per halaman</label>
            <select
              id="announcements-per-page"
              className={cn(adminInput, "w-auto")}
              value={String(perPage)}
              onChange={(e) => {
                setPerPage(Number(e.target.value));
                setPage(1);
              }}
            >
              <option value="10">10</option>
              <option value="20">20</option>
              <option value="50">50</option>
            </select>

            <button type="button" className={adminGhostBtn} disabled={!canPrev} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              Sebelumnya
            </button>
            <button type="button" className={adminGhostBtn} disabled={!canNext} onClick={() => setPage((p) => p + 1)}>
              Berikutnya
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
