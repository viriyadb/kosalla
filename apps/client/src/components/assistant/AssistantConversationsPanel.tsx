"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "@/components/NavLink";
import { MessagesSquare } from "lucide-react";
import { SectionCard, adminGhostBtn, adminInput } from "@/components/admin/ui";
import { SlideOver } from "@/components/admin/SlideOver";
import PageTitle from "@/components/portal/PageTitle";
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

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] text-[var(--k-muted)]">{label}</dt>
      <dd className="mt-0.5 break-words font-semibold text-[var(--k-ink)]">{children}</dd>
    </div>
  );
}

/**
 * Halaman staf "Percakapan Asisten" (G4 §4.2): pertanyaan pertama, organisasi,
 * hasil, waktu; filter Belum terjawab dan rentang hari; klik untuk isi lengkap di panel samping. Visibilitas diatur
 * server (organisasi tim / superadmin semua). Tanpa tombol buat draf artikel.
 */
export default function AssistantConversationsPanel() {
  const [rows, setRows] = useState<StaffConvRow[] | null>(null);
  const [unanswered, setUnanswered] = useState(false);
  const [days, setDays] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<StaffConvDetail | null>(null);

  useEffect(() => {
    let alive = true;
    setError(null);
    listStaffConversations({ unanswered, page, days })
      .then((r) => {
        if (!alive) return;
        setRows(r.data);
        setLastPage(r.meta.last_page);
      })
      .catch((e: Error) => alive && setError(e.message || "Gagal memuat percakapan."));
    return () => {
      alive = false;
    };
  }, [unanswered, page, days]);

  function open(id: number) {
    getStaffConversation(id)
      .then(setDetail)
      .catch((e: Error) => setError(e.message || "Gagal memuat percakapan."));
  }

  return (
    <div className="space-y-6">
      <PageTitle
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
          <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
            <label className="inline-flex min-h-11 items-center gap-2 text-sm text-slate-700">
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
            <select
              aria-label="Rentang waktu"
              className={cn(adminInput, "w-auto")}
              value={days ?? ""}
              onChange={(e) => {
                setDays(e.target.value ? Number(e.target.value) : null);
                setPage(1);
              }}
            >
              <option value="">Semua waktu</option>
              <option value="1">24 jam terakhir</option>
              <option value="7">7 hari terakhir</option>
              <option value="30">30 hari terakhir</option>
              <option value="90">90 hari terakhir</option>
            </select>
          </div>
        }
      >
        {rows === null ? (
          !error && <p className="text-sm text-slate-500">Memuat percakapan…</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-slate-500">{unanswered || days ? "Tidak ada percakapan yang cocok." : "Belum ada percakapan."}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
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
                    <td className="max-w-md py-1 pr-4">
                      <button type="button" className="block min-h-11 w-full truncate text-left font-medium text-slate-900 hover:underline">
                        {r.first_question ?? "—"}
                      </button>
                    </td>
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

      <SlideOver
        wide
        open={detail !== null}
        title="Isi percakapan"
        onClose={() => setDetail(null)}
      >
        {detail && (
          <div className="flex min-h-full flex-col gap-4">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-2xl border border-[var(--k-line)] p-4 text-sm">
              <Fact label="Organisasi">{detail.organization ?? "—"}</Fact>
              <Fact label="Customer">{detail.user ?? "—"}</Fact>
              <Fact label="Hasil">
                <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold", OUTCOME_TONE[detail.outcome ?? "berjalan"])}>
                  {outcomeLabel(detail)}
                </span>
              </Fact>
              <Fact label="Dimulai">
                {fmt(detail.messages[0]?.created_at ?? null)} · {detail.messages.length} pesan
              </Fact>
            </dl>
            {/* Isi percakapan mengisi sisa panel, supaya percakapan pendek tidak tampak kosong. */}
            <div className="flex-1 rounded-2xl border border-[var(--k-line)] bg-[var(--k-paper)] p-4">
              <ConversationTranscript messages={detail.messages} />
              {detail.messages.at(-1)?.role === "user" && (
                <p className="mt-4 rounded-[10px] border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                  Sala belum membalas pesan terakhir ini.
                </p>
              )}
            </div>
            {detail.ticket_id && (
              <Link
                href={`/portal/tickets/${detail.ticket_id}`}
                className="inline-flex min-h-11 items-center justify-center rounded-[10px] border border-[var(--k-petrol)] bg-white px-4 text-sm font-semibold text-[var(--k-petrol)] hover:bg-[var(--k-petrol-2)]"
              >
                Buka tiket {detail.ticket_number ?? `#${detail.ticket_id}`}
              </Link>
            )}
          </div>
        )}
      </SlideOver>
    </div>
  );
}
