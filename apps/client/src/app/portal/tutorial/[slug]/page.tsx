"use client";

import { SURFACE } from "@/lib/surface";
import React, { useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Download, Loader2 } from "lucide-react";
import ArticleBody from "@/components/portal/ArticleBody";
import KnowledgeHelp from "@/components/portal/KnowledgeHelp";
import PageTitle from "@/components/portal/PageTitle";
import { apiFetch, API_BASE, downloadWithAuth } from "@/lib/api";

type Product = { id: number; name: string };

type KBDetail = {
  id?: number;
  title?: string | null;
  slug?: string | null;
  product?: Product | null;
  product_name?: string | null;
  updated_at?: string | null;

  content_html?: string | null;
  body_html?: string | null;
  html?: string | null;
  content?: string | null;
};

function safeDecode(v: string) {
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}

const PROSE =
  "text-base leading-[1.65] text-[var(--k-ink)] break-words " +
  "[&_h1]:mt-7 [&_h1]:mb-2 [&_h1]:text-2xl [&_h1]:font-extrabold [&_h1]:tracking-[-0.02em] " +
  "[&_h2]:mt-7 [&_h2]:mb-2 [&_h2]:text-[22px] [&_h2]:font-extrabold [&_h2]:tracking-[-0.02em] " +
  "[&_h3]:mt-5 [&_h3]:mb-1.5 [&_h3]:text-lg [&_h3]:font-bold " +
  "[&_p]:my-3 " +
  "[&_ul]:list-disc [&_ul]:pl-6 [&_ul]:my-3 " +
  "[&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:my-3 " +
  "[&_li]:my-1 " +
  "[&_blockquote]:border-l-4 [&_blockquote]:border-[var(--k-line)] [&_blockquote]:pl-3 [&_blockquote]:text-[var(--k-muted)] " +
  "[&_pre]:bg-white [&_pre]:border [&_pre]:border-[var(--k-line)] [&_pre]:rounded-[10px] [&_pre]:px-4 [&_pre]:py-3.5 [&_pre]:text-sm [&_pre]:overflow-x-auto " +
  "[&_code]:bg-white [&_code]:px-1 [&_code]:rounded " +
  "[&_a]:text-[var(--k-petrol)] [&_a]:underline " +
  "[&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-[var(--k-line)] [&_th]:p-2 [&_td]:border [&_td]:border-[var(--k-line)] [&_td]:p-2 " +
  "[&_img]:max-w-full [&_img]:h-auto [&_img]:rounded [&_img]:my-3";

const SECONDARY =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[10px] border border-[var(--k-petrol)] bg-white px-4 text-sm font-semibold text-[var(--k-petrol)] hover:bg-[var(--k-petrol-2)] disabled:cursor-not-allowed disabled:opacity-60 " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--k-petrol)]";

export default function TutorialDetailPage() {
  const router = useRouter();
  const params = useParams<{ slug: string }>();
  const sp = useSearchParams();

  const slug = params?.slug;

  const backTarget = useMemo(() => {
    const back = sp.get("back");
    if (back) return safeDecode(back);

    const ret = sp.get("return") || sp.get("back"); // kompatibel
    if (ret) return safeDecode(ret);

    return "/portal/tutorial";
  }, [sp]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState<KBDetail | null>(null);
  const [exporting, setExporting] = useState(false);

  async function handleExportPdf() {
    const articleSlug = data?.slug ?? slug;
    if (!articleSlug) return;
    setExporting(true);
    setError("");
    try {
      // Teruskan org_id bila ada (dibutuhkan superadmin/viriyastaff), ikut pola existing.
      const orgId = sp.get("org_id");
      const qs = orgId ? `?org_id=${encodeURIComponent(orgId)}` : "";
      const url = `${API_BASE}/portal/kb/articles/${articleSlug}/export-pdf${qs}`;
      await downloadWithAuth(url, `knowledge-base-${articleSlug}.pdf`);
    } catch (e: any) {
      setError(e?.message ?? "Gagal mengunduh PDF.");
    } finally {
      setExporting(false);
    }
  }

  async function load() {
    setLoading(true);
    setError("");
    try {
      // org_id dari tautan (mis. kartu artikel di tiket) untuk staf Viriya; customer diabaikan server.
      const orgId = sp.get("org_id");
      const json = await apiFetch<any>(`/portal/kb/articles/${slug}${orgId ? `?org_id=${encodeURIComponent(orgId)}` : ""}`);
      const obj = (json?.data ?? json?.article ?? json) as KBDetail;
      setData(obj ?? null);
    } catch (e: any) {
      setError(e?.message ?? "Gagal memuat artikel.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  const title = data?.title ?? slug;
  const productName = data?.product?.name ?? data?.product_name ?? null;
  const updated = data?.updated_at ? new Date(data.updated_at) : null;
  const note = [
    productName,
    updated && !Number.isNaN(updated.getTime())
      ? `diperbarui ${updated.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const html =
    data?.content_html ??
    data?.body_html ??
    data?.html ??
    data?.content ??
    "<p>Artikel ini belum ada isinya.</p>";

  // Remah roti kembali ke daftar (dengan saringannya); asal selain daftar mendapat tombol Kembali sendiri.
  const fromList = backTarget === "/portal/tutorial" || backTarget.startsWith("/portal/tutorial?");
  const heading = loading ? "Pengetahuan" : data ? title : "Artikel tidak bisa dibuka";

  return (
    <div className="max-w-[900px]">
      {!fromList && (
        <button type="button" onClick={() => router.push(backTarget)} className={`mb-4 ${SECONDARY}`}>
          <ArrowLeft aria-hidden className="size-4" />
          Kembali
        </button>
      )}

      <PageTitle
        title={heading}
        subtitle={data && !loading ? note : undefined}
        breadcrumb={loading ? undefined : [{ label: "Pengetahuan", href: fromList ? backTarget : "/portal/tutorial" }, { label: heading }]}
        action={
          data && !loading ? (
            <button type="button" onClick={handleExportPdf} disabled={exporting} className={SECONDARY}>
              {exporting ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Download aria-hidden className="size-4" />}
              {exporting ? "Menyiapkan…" : "Unduh PDF"}
            </button>
          ) : undefined
        }
      />

      {error && (
        <div role="alert" className="mt-5 rounded-[10px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <p className="mt-7 text-[var(--k-muted)]">Memuat artikel…</p>
      ) : (
        <>
          {data ? (
            <article className={`${SURFACE} mt-7 max-w-[760px] p-5 sm:p-7`}>
              <ArticleBody html={html} className={PROSE} />
            </article>
          ) : (
            !error && <p className="mt-7 text-[var(--k-muted)]">Artikel tidak ditemukan.</p>
          )}
          <div className="mt-6 max-w-[760px]">
            <KnowledgeHelp title={data ? "Masih terkendala?" : "Butuh bantuan?"} />
          </div>
        </>
      )}
    </div>
  );
}
