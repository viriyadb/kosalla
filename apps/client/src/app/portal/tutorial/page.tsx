"use client";

import { LIST_SURFACE } from "@/lib/surface";
import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "@/components/NavLink";
import { useSearchParams } from "next/navigation";
import KnowledgeHelp from "@/components/portal/KnowledgeHelp";
import PageTitle from "@/components/portal/PageTitle";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/utils";

type Product = { id: number; name: string };

type KBArticle = {
  id?: number;
  title?: string | null;
  slug: string;
  product_id?: number | null;
  product?: Product | null;
  product_name?: string | null;
  updated_at?: string | null;
};

type KBListResponse = {
  data: KBArticle[];
  products?: Product[];
};

function safeDecode(v: string) {
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}

/** "Oracle DB · diperbarui 20 Des 2026" */
function articleNote(a: KBArticle): string {
  const d = a.updated_at ? new Date(a.updated_at) : null;
  const date =
    d && !Number.isNaN(d.getTime())
      ? `diperbarui ${d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}`
      : null;
  return [a.product?.name ?? a.product_name, date].filter(Boolean).join(" · ");
}

/** API daftar artikel tidak mengirim daftar produk, jadi pilihannya dikumpulkan dari artikel yang sudah termuat. */
function mergeProducts(prev: Product[], json: KBListResponse | null): Product[] {
  const byId = new Map(prev.map((p) => [p.id, p]));
  for (const p of json?.products ?? []) byId.set(p.id, p);
  for (const a of json?.data ?? []) {
    const id = a.product?.id ?? a.product_id;
    const name = a.product?.name ?? a.product_name;
    if (id && name) byId.set(id, { id, name });
  }
  return [...byId.values()].sort((x, y) => x.name.localeCompare(y.name, "id"));
}

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--k-petrol)]";
const SECONDARY = `inline-flex min-h-11 shrink-0 items-center justify-center rounded-[10px] border border-[var(--k-petrol)] bg-white px-4 text-sm font-semibold text-[var(--k-petrol)] hover:bg-[var(--k-petrol-2)] ${FOCUS}`;

export default function TutorialListPage() {
  const sp = useSearchParams();

  // ✅ balik ke mana saat keluar dari modul preview
  const returnTo = useMemo(() => {
    const raw = sp.get("return") || sp.get("back"); // kompatibel link lama
    return raw ? safeDecode(raw) : "";
  }, [sp]);

  // ✅ URL list sekarang (untuk detail balik ke list)
  const listUrl = useMemo(() => {
    const qs = sp.toString();
    return qs ? `/portal/tutorial?${qs}` : "/portal/tutorial";
  }, [sp]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [q, setQ] = useState("");
  const [productId, setProductId] = useState<number | "">("");

  const [products, setProducts] = useState<Product[]>([]);
  const [items, setItems] = useState<KBArticle[]>([]);
  // Kata dan produk milik daftar yang sedang tampil (bukan yang baru diketik).
  const [shown, setShown] = useState<{ q: string; productId: number | "" }>({ q: "", productId: "" });

  const loadedQ = useRef(""); // kata cari pada permintaan terakhir
  const reqIdRef = useRef(0); // jawaban lama tidak menimpa yang baru

  async function load() {
    const myReq = ++reqIdRef.current;
    loadedQ.current = q;
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams();
      qs.set("per_page", "20");
      if (q.trim()) qs.set("q", q.trim());
      if (productId !== "") qs.set("product_id", String(productId));

      const json = await apiFetch<KBListResponse>(`/portal/kb/articles?${qs.toString()}`);
      if (myReq !== reqIdRef.current) return;
      setItems(json?.data ?? []);
      setProducts((prev) => mergeProducts(prev, json));
      setShown({ q: q.trim(), productId });
    } catch (e: any) {
      if (myReq !== reqIdRef.current) return;
      setError(e?.message ?? "Gagal memuat daftar panduan.");
    } finally {
      if (myReq === reqIdRef.current) setLoading(false);
    }
  }

  // Jeda hanya saat mengetik; membuka halaman dan memilih produk langsung dimuat.
  useEffect(() => {
    const timer = setTimeout(() => load(), q === loadedQ.current ? 0 : 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, productId]);

  const articleUrl = (slug: string) =>
    `/portal/tutorial/${slug}` +
    `?back=${encodeURIComponent(listUrl)}` +
    (returnTo ? `&return=${encodeURIComponent(returnTo)}` : "");

  let body: React.ReactNode;
  if (loading) {
    body = <p className="py-8 text-[var(--k-muted)]">Memuat artikel…</p>;
  } else if (error) {
    body = (
      <div role="alert" className="flex flex-wrap items-center gap-4 py-6">
        <p className="text-sm text-[var(--k-signal)]">{error}</p>
        <button type="button" onClick={load} className={SECONDARY}>
          Coba lagi
        </button>
      </div>
    );
  } else if (items.length === 0) {
    body = shown.q ? (
      <div className="flex flex-wrap items-center gap-4 py-6">
        <p className="min-w-0 break-words text-[var(--k-muted)]">{`Tidak ada artikel yang cocok dengan "${shown.q}".`}</p>
        <button type="button" onClick={() => setQ("")} className={SECONDARY}>
          Hapus pencarian
        </button>
      </div>
    ) : (
      <p className="py-8 text-[var(--k-muted)]">
        {shown.productId === "" ? "Belum ada artikel untuk produk Anda." : "Belum ada artikel untuk produk ini."}
      </p>
    );
  } else {
    body = (
      <ul>
        {items.map((a) => {
          const title = a.title ?? a.slug;
          return (
            <li
              key={a.slug}
              className="flex flex-col gap-3 border-b border-[var(--k-line)] py-5 sm:flex-row sm:items-center sm:justify-between sm:gap-5"
            >
              <div className="min-w-0">
                <Link href={articleUrl(a.slug)} className={`break-words text-base font-bold text-[var(--k-ink)] hover:underline ${FOCUS}`}>
                  {title}
                </Link>
                <p className="mt-1 break-words text-[13.5px] text-[var(--k-muted)]">{articleNote(a)}</p>
              </div>
              <Link href={articleUrl(a.slug)} aria-label={`Baca ${title}`} className={SECONDARY}>
                Baca
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <div className="max-w-[1040px]">
      <PageTitle title="Pengetahuan" subtitle="Panduan dan jawaban untuk produk yang Anda pakai." />

      <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
        {products.length > 0 && (
          <div role="group" aria-label="Produk" className="flex min-w-0 flex-wrap gap-2">
            {[{ id: "" as const, name: "Semua produk" }, ...products].map((p) => {
              const active = productId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setProductId(p.id)}
                  className={cn(
                    "min-h-11 rounded-full border px-4 text-sm font-semibold transition-colors",
                    FOCUS,
                    active
                      ? "border-[var(--k-petrol)] bg-[var(--k-petrol)] text-white"
                      : "border-[var(--k-line)] bg-white text-[var(--k-ink)] hover:bg-[var(--k-petrol-2)]"
                  )}
                >
                  {p.name}
                </button>
              );
            })}
          </div>
        )}
        <input
          type="search"
          aria-label="Cari panduan"
          placeholder="Cari panduan"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className={`min-h-11 w-full rounded-[10px] border border-[var(--k-line)] bg-white px-4 text-sm placeholder:text-[var(--k-muted)] sm:w-[280px] ${FOCUS}`}
        />
      </div>

      <div className={`${LIST_SURFACE} mt-6`}>{body}</div>

      <div className="mt-7">
        <KnowledgeHelp title="Belum menemukan jawabannya?" />
      </div>
    </div>
  );
}
