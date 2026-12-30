"use client";

import { useEffect, useState } from "react";
import Link from "@/components/NavLink";
import { TrendingUp } from "lucide-react";
import { SectionCard, adminGhostBtn } from "@/components/admin/ui";
import PageTitle from "@/components/portal/PageTitle";
import { approx, articleUrl, createTopicArticle, listAiTopics, type TopicsPayload } from "@/lib/ai-topics";

const fmtDate = (d: string | null) =>
  d ? new Date(`${d}T00:00:00`).toLocaleDateString("id-ID", { dateStyle: "long" }) : "";

type RowState = { busy?: boolean; draftId?: number; message?: string };

/**
 * Halaman "Topik masalah" (G4 fitur 25): rekap harian tiket 7 hari terakhir,
 * sesuai organisasi yang boleh dilihat. "✦ Buat artikel KB" menyiapkan draf yang
 * masuk alur tinjau artikel seperti biasa (tidak terbit sendiri).
 */
export default function AiTopicsPanel({ linkArticles = true }: {
  /** false di Admin: editor artikel hanya ada di portal staf (superadmin dialihkan dari portal). */
  linkArticles?: boolean;
}) {
  const [data, setData] = useState<TopicsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<Record<number, RowState>>({});

  useEffect(() => {
    listAiTopics()
      .then(setData)
      .catch((e: Error) => setError(e.message || "Gagal memuat topik."));
  }, []);

  async function createArticle(id: number) {
    setRows((r) => ({ ...r, [id]: { busy: true } }));
    try {
      const res = await createTopicArticle(id);
      setRows((r) => ({ ...r, [id]: { draftId: res.user_article_id } }));
    } catch (e) {
      setRows((r) => ({ ...r, [id]: { message: (e as Error).message || "Draf artikel gagal dibuat." } }));
    }
  }

  return (
    <div className="space-y-6">
      <PageTitle
        title="Topik masalah"
        subtitle={
          data?.recap_date
            ? `Rekap ${fmtDate(data.recap_date)} · tiket 7 hari terakhir`
            : "Masalah yang sering muncul, dikelompokkan AI setiap hari."
        }
      />

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <SectionCard icon={<TrendingUp className="size-4" />} title="Daftar topik">
        {data === null ? (
          !error && <p className="text-sm text-slate-500">Memuat topik…</p>
        ) : data.topics.length === 0 ? (
          <p className="text-sm text-slate-500">Belum ada rekap topik. Rekap berjalan setiap hari pukul 06.00.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-slate-500">
                  <th className="py-2 pr-4">Topik</th>
                  <th className="py-2 pr-4">Produk</th>
                  <th className="py-2 pr-4">Jumlah</th>
                  <th className="py-2">Artikel</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.topics.map((t) => {
                  const st = rows[t.id] ?? {};
                  return (
                    <tr key={t.id} className="align-top">
                      <td className="py-2.5 pr-4 font-medium text-slate-900">{t.label}</td>
                      <td className="py-2.5 pr-4 text-slate-700">{t.product?.name ?? "—"}</td>
                      <td className="py-2.5 pr-4 tabular-nums text-slate-700">{approx(t.approx_count)}</td>
                      <td className="py-2.5">
                        {st.draftId && linkArticles ? (
                          <div className="space-y-1">
                            <Link href={articleUrl(st.draftId)} className="text-sm font-semibold text-teal-700 underline">
                              Buka draf artikel
                            </Link>
                            <p className="text-xs text-slate-500">Draf masuk alur tinjau seperti biasa; tidak terbit sendiri.</p>
                          </div>
                        ) : st.draftId ? (
                          <p className="text-xs text-slate-600">
                            Draf #{st.draftId} dibuat. Buka lewat portal staf → Pengetahuan; draf masuk alur tinjau seperti biasa.
                          </p>
                        ) : t.user_article_id && linkArticles ? (
                          <Link href={articleUrl(t.user_article_id)} className="text-sm text-teal-700 underline">
                            Artikel sudah ada
                          </Link>
                        ) : t.user_article_id ? (
                          <span className="text-sm text-slate-600">Artikel sudah ada (draf #{t.user_article_id})</span>
                        ) : t.can_create_article ? (
                          <div className="space-y-1">
                            <button type="button" className={adminGhostBtn} disabled={st.busy} onClick={() => createArticle(t.id)}>
                              {st.busy ? "Menyusun draf…" : "✦ Buat artikel KB"}
                            </button>
                            {st.message && <p className="text-xs text-slate-500">{st.message}</p>}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
