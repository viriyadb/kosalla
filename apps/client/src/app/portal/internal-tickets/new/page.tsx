"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import AttachmentPicker from "@/components/portal/AttachmentPicker";
import PageTitle from "@/components/portal/PageTitle";
import { useUploadQueue } from "@/hooks/useUploadQueue";
import {
  TARGET_MISSING_TEXT,
  createInternalTicket,
  getInternalOptions,
  textToHtml,
  type InternalOptions,
  type InternalTicketInput,
} from "@/lib/internal-tickets";

const inputCls = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-100";

export default function NewInternalTicketPage() {
  const router = useRouter();
  const uploads = useUploadQueue();
  const [opts, setOpts] = useState<InternalOptions | null>(null);
  const [productId, setProductId] = useState("");
  const [priority, setPriority] = useState<InternalTicketInput["priority"]>("normal");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    getInternalOptions()
      .then(setOpts)
      .catch((e) => setError(e?.message ?? "Gagal memuat formulir"));
  }, []);

  const target = opts?.target_team ?? null;
  const loaded = opts !== null;

  async function onSubmit() {
    setError("");
    if (!productId) return setError("Produk Viriya wajib dipilih.");
    if (!subject.trim()) return setError("Judul wajib diisi.");
    if (!description.trim()) return setError("Deskripsi wajib diisi.");
    if (!uploads.ready) return;

    setSubmitting(true);
    uploads.hold(true);
    try {
      const res = await createInternalTicket({
        master_product_id: Number(productId),
        subject: subject.trim(),
        description_html: textToHtml(description.trim()),
        priority,
        upload_ids: uploads.uploadIds,
      });
      router.push(`/portal/tickets/${res.id}`);
    } catch (e: any) {
      setError(e?.message ?? "Gagal mengirim tiket internal");
      uploads.hold(false);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageTitle
        title="Buat tiket internal"
        subtitle="Laporkan bug di produk milik Viriya. Tiket internal tidak terlihat oleh customer."
        breadcrumb={[{ label: "Tiket Internal", href: "/portal/internal-tickets" }, { label: "Buat tiket internal" }]}
      />

      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-3 text-xs font-bold uppercase tracking-wide text-slate-600">Tujuan &amp; produk</div>
        <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
          <div className="space-y-1">
            <span className="text-sm font-semibold text-slate-700">Tujuan</span>
            {loaded && !target ? (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">{TARGET_MISSING_TEXT}</p>
            ) : (
              <div className="flex items-center gap-2 rounded-lg border border-teal-500 bg-teal-50 px-3 py-2 text-sm font-semibold text-teal-700">
                <Lock className="size-4" aria-hidden />
                {target ? target.name : "Memuat..."}
              </div>
            )}
            <p className="text-xs text-slate-500">Semua tiket internal ditangani tim ini.</p>
          </div>
          <label className="space-y-1">
            <span className="text-sm font-semibold text-slate-700">Produk Viriya *</span>
            <select className={inputCls} value={productId} onChange={(e) => setProductId(e.target.value)}>
              <option value="">Pilih produk</option>
              {(opts?.products ?? []).map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <span className="block text-xs text-slate-500">Hanya produk milik Viriya.</span>
          </label>
          <label className="space-y-1">
            <span className="text-sm font-semibold text-slate-700">Prioritas</span>
            <select className={inputCls} value={priority} onChange={(e) => setPriority(e.target.value as InternalTicketInput["priority"])}>
              <option value="low">Rendah</option>
              <option value="normal">Normal</option>
              <option value="high">Tinggi</option>
            </select>
          </label>
          <div className="space-y-1">
            <span className="text-sm font-semibold text-slate-700">PIC</span>
            <p className="rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-500">Dipilih otomatis di tim tujuan</p>
            <p className="text-xs text-slate-500">Team Lead tim tujuan bisa mengganti PIC.</p>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-3 text-xs font-bold uppercase tracking-wide text-slate-600">Bug</div>
        <div className="space-y-4 p-5">
          <label className="block space-y-1">
            <span className="text-sm font-semibold text-slate-700">Judul *</span>
            <input className={inputCls} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Ringkas masalahnya" />
          </label>
          <label className="block space-y-1">
            <span className="text-sm font-semibold text-slate-700">Deskripsi *</span>
            <textarea
              className={`${inputCls} min-h-32`}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={"Langkah:\nHasil:\nHarapan:"}
            />
          </label>
          <div className="space-y-1">
            <span className="text-sm font-semibold text-slate-700">Lampiran</span>
            <AttachmentPicker queue={uploads} disabled={submitting} />
          </div>
        </div>
      </section>

      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => router.push("/portal/internal-tickets")} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700">
          Batal
        </button>
        <button
          type="button"
          onClick={onSubmit}
          disabled={!target || submitting || !uploads.ready}
          className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
        >
          {submitting ? "Mengirim..." : `Kirim ke ${target?.name ?? "tim tujuan"}`}
        </button>
      </div>
    </div>
  );
}
