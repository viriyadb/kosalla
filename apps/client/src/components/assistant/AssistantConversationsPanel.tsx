"use client";

import { useEffect, useState } from "react";
import { MessagesSquare } from "lucide-react";
import { PageHead, SectionCard, adminGhostBtn } from "@/components/admin/ui";
import ConversationTranscript from "@/components/assistant/ConversationTranscript";
import { cn } from "@/lib/utils";
import {
  getStaffConversation,
  listStaffConversations,
  outcomeLabel,
  type StaffConvDetail,
  type StaffConvRow,
} from "@/lib/assistant";

const fmt = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" })
    : "—";

const OUTCOME_TONE: Record<string, string> = {
  terjawab: "bg-teal-50 text-teal-700",
  belum_terjawab: "bg-amber-50 text-amber-700",
  luar_lingkup: "bg-slate-100 text-slate-600",
  produk_lain: "bg-orange-50 text-orange-700",
  jadi_tiket: "bg-indigo-50 text-indigo-700",
  berjalan: "bg-slate-100 text-slate-600",
};

/**
 * Halaman staf "Percakapan Asisten" (G4 §4.2): pertanyaan pertama, organisasi,
 * hasil, waktu; filter Belum terjawab; klik untuk isi lengkap. Visibilitas diatur
 * server (organisasi tim / superadmin semua). Tanpa tombol buat draf artikel.
 */
export default function AssistantConversationsPanel() {
  const [rows, setRows] = useState<StaffConvRow[] | null>(null);
  const [unanswered, setUnanswered] = useState(false);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<StaffConvDetail | null>(null);

  useEffect(() => {
    let alive = true;
    setError(null);
    listStaffConversations({ unanswered, page })
      .then((r) => {
        if (!alive) return;
        setRows(r.data);
        setLastPage(r.meta.last_page);
      })
      .catch((e: Error) => alive && setError(e.message || "Gagal memuat percakapan."));
    return () => {
      alive = false;
    };
  }, [unanswered, page]);

  function open(id: number) {
    getStaffConversation(id)
      .then(setDetail)
      .catch((e: Error) => setError(e.message || "Gagal memuat percakapan."));
  }

  return (
    <div className="space-y-6">
      <PageHead
        icon={<MessagesSquare className="size-5" />}
        title="Percakapan Asisten"
        subtitle="Pertanyaan customer ke Asisten AI. Percakapan tanpa tiket dihapus otomatis setelah 90 hari."
      />

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <SectionCard
        icon={<MessagesSquare className="size-4" />}
        title="Daftar percakapan"
        action={
          <label className="inline-flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={unanswered}
              onChange={(e) => {
                setUnanswered(e.target.checked);
                setPage(1);
              }}
            />
            Belum terjawab saja
          </label>
        }
      >
        {rows === null ? (
          !error && <p className="text-sm text-slate-500">Memuat percakapan…</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-slate-500">Belum ada percakapan.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-slate-500">
                  <th className="py-2 pr-4">Pertanyaan pertama</th>
                  <th className="py-2 pr-4">Organisasi</th>
                  <th className="py-2 pr-4">Hasil</th>
                  <th className="py-2">Waktu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => open(r.id)}
                    className={cn("cursor-pointer hover:bg-slate-50", detail?.id === r.id && "bg-teal-50/50")}
                  >
                    <td className="max-w-md truncate py-2.5 pr-4 font-medium text-slate-900">{r.first_question ?? "—"}</td>
                    <td className="py-2.5 pr-4 text-slate-700">{r.organization ?? "—"}</td>
                    <td className="py-2.5 pr-4">
                      <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold", OUTCOME_TONE[r.outcome ?? "berjalan"])}>
                        {outcomeLabel(r)}
                      </span>
                    </td>
                    <td className="py-2.5 text-slate-500">{fmt(r.updated_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {lastPage > 1 && (
          <div className="mt-4 flex items-center justify-end gap-2 text-sm text-slate-600">
            <button type="button" className={adminGhostBtn} disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Sebelumnya
            </button>
            <span>
              {page} / {lastPage}
            </span>
            <button type="button" className={adminGhostBtn} disabled={page >= lastPage} onClick={() => setPage((p) => p + 1)}>
              Berikutnya
            </button>
          </div>
        )}
      </SectionCard>

      {detail && (
        <SectionCard
          icon={<MessagesSquare className="size-4" />}
          title={`${detail.organization ?? "—"} · ${detail.user ?? "—"}`}
          subtitle={outcomeLabel(detail)}
          action={
            <button type="button" className={adminGhostBtn} onClick={() => setDetail(null)}>
              Tutup
            </button>
          }
        >
          <ConversationTranscript messages={detail.messages} />
        </SectionCard>
      )}
    </div>
  );
}
