"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import {
  getInternalOptions,
  listInternalTickets,
  type InternalOptions,
  type InternalScope,
  type InternalTicketRow,
} from "@/lib/internal-tickets";

const TABS: { scope: InternalScope; label: string; targetOnly?: boolean }[] = [
  { scope: "assigned", label: "Ditugaskan ke saya", targetOnly: true },
  { scope: "mine", label: "Tiket yang saya buat" },
  { scope: "division", label: "Semua tiket internal divisi saya" },
];

/** Status 3 tahap (sama dengan beranda): Diterima → Dikerjakan → Selesai. */
function statusOf(t: InternalTicketRow): { label: string; cls: string } {
  if (["closed", "resolved"].includes(t.status)) return { label: "Selesai", cls: "bg-green-100 text-green-800" };
  if (t.assignee_name) return { label: "Dikerjakan", cls: "bg-blue-50 text-blue-700" };
  return { label: "Diterima", cls: "bg-slate-100 text-slate-600" };
}

export default function InternalTicketsPage() {
  const [scope, setScope] = useState<InternalScope>("mine");
  const [rows, setRows] = useState<InternalTicketRow[]>([]);
  const [opts, setOpts] = useState<InternalOptions | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    getInternalOptions()
      .then((o) => {
        setOpts(o);
        // Anggota tim tujuan (RND) menangani tiket: buka "Ditugaskan ke saya".
        if (o?.is_target_member) setScope("assigned");
      })
      .catch(() => setOpts(null));
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    listInternalTickets(scope)
      .then((r) => alive && setRows(r))
      .catch((e) => alive && setError(e?.message ?? "Gagal memuat tiket internal"))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [scope]);

  const target = opts?.target_team?.name;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">
          Laporkan bug di produk milik Viriya ke {target ?? "tim tujuan"}. Tiket internal tidak terlihat oleh customer.
        </p>
        <Link
          href="/portal/internal-tickets/new"
          className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700"
        >
          <Plus className="size-4" />
          {target ? `Buat tiket ke ${target}` : "Buat tiket internal"}
        </Link>
      </div>

      <div className="flex gap-2">
        {TABS.filter((t) => !t.targetOnly || opts?.is_target_member).map((t) => (
          <button
            key={t.scope}
            type="button"
            onClick={() => setScope(t.scope)}
            className={
              scope === t.scope
                ? "rounded-lg bg-teal-50 px-3 py-1.5 text-sm font-semibold text-teal-700"
                : "rounded-lg px-3 py-1.5 text-sm font-medium text-slate-500 hover:bg-slate-100"
            }
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">No. tiket</th>
              <th className="px-4 py-3">Judul</th>
              <th className="px-4 py-3">Produk</th>
              <th className="px-4 py-3">PIC</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Diperbarui</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={6} className="px-4 py-6 text-center text-slate-400">Memuat...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-6 text-center text-slate-400">Belum ada tiket internal.</td></tr>
            ) : (
              rows.map((t) => {
                const s = statusOf(t);
                return (
                  <tr key={t.id} className="border-t border-slate-100">
                    <td className="px-4 py-3 font-semibold text-teal-700">
                      <Link href={`/portal/tickets/${t.id}`}>{t.ticket_number}</Link>
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      <Link href={`/portal/tickets/${t.id}`}>{t.subject}</Link>
                    </td>
                    <td className="px-4 py-3">{t.product_name ?? "-"}</td>
                    <td className="px-4 py-3">{t.assignee_name ?? <span className="text-slate-400">Dipilih otomatis</span>}</td>
                    <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.cls}`}>{s.label}</span></td>
                    <td className="px-4 py-3 text-slate-500">{new Date(t.updated_at).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
