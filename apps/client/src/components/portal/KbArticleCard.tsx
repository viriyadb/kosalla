import React from "react";
import { BookOpen } from "lucide-react";
import type { KbCardArticle } from "@/lib/kb-insert";

/**
 * Kartu artikel KB di balasan (fitur 21). Artikel bisa panjang, jadi dibuka di
 * halaman artikel penuh (tab baru), sama seperti saran KB di form tiket baru.
 * `organizationId` = organisasi tiket: staf Viriya butuh org_id untuk membaca
 * artikel produk milik customer; untuk customer server mengabaikannya.
 */
export default function KbArticleCard({ article, organizationId }: { article: KbCardArticle; organizationId?: number | null }) {
  const href = `/portal/tutorial/${article.slug}${organizationId ? `?org_id=${organizationId}` : ""}`;

  return (
    <div className="flex items-start justify-between gap-3 max-sm:flex-col rounded-xl border border-teal-200 bg-teal-50/50 p-3">
      <div className="flex min-w-0 items-start gap-2">
        <BookOpen className="mt-0.5 size-4 shrink-0 text-teal-600" aria-hidden />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900">{article.title}</p>
          <p className="text-xs text-slate-500">Artikel Pengetahuan{article.product_name ? ` · ${article.product_name}` : ""}</p>
        </div>
      </div>
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-teal-300 bg-white px-3 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-50"
      >
        <BookOpen className="size-3.5" aria-hidden />
        Baca artikel
      </a>
    </div>
  );
}
