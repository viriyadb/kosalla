"use client";

import { useCallback, useEffect, useState } from "react";
import { FileStack, Upload } from "lucide-react";
import { Field, PageHead, SectionCard, adminGhostBtn, adminInput, adminPrimaryBtn } from "@/components/admin/ui";
import { cn } from "@/lib/utils";
import {
  ACCEPT,
  AUDIENCE_LABEL,
  MAX_UPLOAD_BYTES,
  deleteAiDocument,
  getAiDocumentOptions,
  listAiDocuments,
  replaceAiDocument,
  retryAiDocument,
  statusLabel,
  uploadAiDocument,
  type AiDocAudience,
  type AiDocOption,
  type AiDocRow,
} from "@/lib/ai-documents";

const POLL_MS = 5000;
const TOO_BIG = "Ukuran file maksimal 50 MB.";

const fmt = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" })
    : "";

const STATUS_TONE: Record<AiDocRow["status"], string> = {
  processing: "bg-amber-50 text-amber-700",
  ready: "bg-teal-50 text-teal-700",
  failed: "bg-rose-50 text-rose-700",
};

function UploadForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [opts, setOpts] = useState<{ products: AiDocOption[]; organizations: AiDocOption[] } | null>(null);
  const [productId, setProductId] = useState("");
  const [orgId, setOrgId] = useState("");
  const [audience, setAudience] = useState<AiDocAudience>("staff");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getAiDocumentOptions().then(setOpts).catch((e: Error) => setError(e.message));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!productId) return setError("Pilih produk.");
    if (!file) return setError("Pilih file dokumen.");
    if (file.size > MAX_UPLOAD_BYTES) return setError(TOO_BIG);

    const fd = new FormData();
    fd.append("file", file);
    fd.append("master_product_id", productId);
    if (orgId) fd.append("organization_id", orgId);
    fd.append("audience", audience);
    setBusy(true);
    try {
      await uploadAiDocument(fd);
      onDone();
    } catch (err) {
      setError((err as Error).message || "Gagal mengunggah dokumen.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mb-5 space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Produk" required>
          <select id="ai-doc-product" aria-label="Produk" className={adminInput} value={productId} onChange={(e) => setProductId(e.target.value)}>
            <option value="">Pilih produk</option>
            {opts?.products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Organisasi">
          <select aria-label="Organisasi" className={adminInput} value={orgId} onChange={(e) => setOrgId(e.target.value)}>
            <option value="">Semua (dokumen produk)</option>
            {opts?.organizations.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <fieldset>
        <legend className="mb-1.5 text-sm font-semibold text-slate-700">Label</legend>
        <div className="flex flex-wrap gap-4 text-sm text-slate-700">
          {(Object.keys(AUDIENCE_LABEL) as AiDocAudience[]).map((a) => (
            <label key={a} className="inline-flex items-center gap-2">
              <input type="radio" name="audience" value={a} checked={audience === a} onChange={() => setAudience(a)} />
              {AUDIENCE_LABEL[a]}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="File (PDF, DOCX, PPTX, XLSX, PNG, JPG · maks 50 MB · ±500 halaman)" required>
        <input
          type="file"
          aria-label="File dokumen"
          accept={ACCEPT}
          className="block w-full text-sm"
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setError(null);
          }}
        />
      </Field>
      {error && (
        <p role="alert" className="text-sm text-rose-700">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" className={adminPrimaryBtn} disabled={busy}>
          {busy ? "Mengunggah…" : "Unggah"}
        </button>
        <button type="button" className={adminGhostBtn} onClick={onCancel}>
          Batal
        </button>
      </div>
    </form>
  );
}

/** Dokumen sumber AI (G4 fitur 27). Dipakai di portal staf dan Admin. */
export default function AiDocumentsPanel() {
  const [rows, setRows] = useState<AiDocRow[] | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [replaceId, setReplaceId] = useState<number | null>(null);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(() => {
    listAiDocuments()
      .then((res) => {
        setRows(res.data);
        setCanManage(res.can_manage);
      })
      .catch((e: Error) => setError(e.message || "Gagal memuat dokumen."));
  }, []);

  useEffect(load, [load]);

  const processing = rows?.some((r) => r.status === "processing") ?? false;
  useEffect(() => {
    if (!processing) return;
    const t = setTimeout(load, POLL_MS);
    return () => clearTimeout(t);
  }, [processing, rows, load]);

  async function act(id: number, fn: () => Promise<unknown>) {
    setError(null);
    setBusyId(id);
    try {
      await fn();
      load();
    } catch (e) {
      setError((e as Error).message || "Aksi gagal.");
    } finally {
      setBusyId(null);
    }
  }

  function replace(id: number, file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) return setError(TOO_BIG);
    const fd = new FormData();
    fd.append("file", file);
    setReplaceId(null);
    void act(id, () => replaceAiDocument(id, fd));
  }

  return (
    <div className="space-y-6">
      <PageHead
        icon={<FileStack className="size-5" />}
        title="Dokumen AI"
        subtitle="Sumber jawaban AI. Customer tidak melihat atau mengunduh file; jawaban hanya menyebut nama file dan halaman."
      />

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <SectionCard
        icon={<FileStack className="size-4" />}
        title="Daftar dokumen"
        action={
          canManage && !showForm ? (
            <button type="button" className={adminPrimaryBtn} onClick={() => setShowForm(true)}>
              <Upload className="size-4" />
              Unggah dokumen
            </button>
          ) : undefined
        }
      >
        {showForm && (
          <UploadForm
            onCancel={() => setShowForm(false)}
            onDone={() => {
              setShowForm(false);
              load();
            }}
          />
        )}
        {rows && !canManage && <p className="mb-3 text-sm text-slate-500">Anda hanya dapat melihat dokumen tim Anda.</p>}
        {rows === null ? (
          !error && <p className="text-sm text-slate-500">Memuat dokumen…</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-slate-500">Belum ada dokumen.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-slate-500">
                  <th className="py-2 pr-4">Nama file</th>
                  <th className="py-2 pr-4">Produk</th>
                  <th className="py-2 pr-4">Organisasi</th>
                  <th className="py-2 pr-4">Label</th>
                  <th className="py-2 pr-4">Versi</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Diubah</th>
                  <th className="py-2">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.id} className="align-top">
                    <td className="py-2.5 pr-4 font-medium text-slate-900">{r.name}</td>
                    <td className="py-2.5 pr-4 text-slate-700">{r.product?.name ?? "—"}</td>
                    <td className="py-2.5 pr-4 text-slate-700">{r.organization?.name ?? "Semua"}</td>
                    <td className="py-2.5 pr-4 text-slate-700">{AUDIENCE_LABEL[r.audience]}</td>
                    <td className="py-2.5 pr-4 tabular-nums text-slate-700">v{r.version}</td>
                    <td className="py-2.5 pr-4">
                      <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold", STATUS_TONE[r.status])}>
                        {statusLabel(r)}
                      </span>
                      {r.error && <p className="mt-1 max-w-xs text-xs text-rose-700">{r.error}</p>}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-500">
                      {fmt(r.updated_at)}
                      {r.uploaded_by && <span className="block text-xs">{r.uploaded_by}</span>}
                    </td>
                    <td className="py-2.5">
                      {r.can_manage && (
                        <div className="flex flex-wrap gap-1.5">
                          {replaceId === r.id ? (
                            <input
                              type="file"
                              aria-label={`File versi baru ${r.name}`}
                              accept={ACCEPT}
                              className="text-xs"
                              onChange={(e) => replace(r.id, e.target.files?.[0])}
                            />
                          ) : (
                            <button type="button" className={adminGhostBtn} disabled={busyId === r.id} onClick={() => setReplaceId(r.id)}>
                              Ganti versi
                            </button>
                          )}
                          {r.status === "failed" && (
                            <button
                              type="button"
                              className={adminGhostBtn}
                              disabled={busyId === r.id}
                              onClick={() => act(r.id, () => retryAiDocument(r.id))}
                            >
                              Ulangi
                            </button>
                          )}
                          {confirmId === r.id ? (
                            <span className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                              Hapus dokumen ini?
                              <button
                                type="button"
                                className={cn(adminGhostBtn, "border-rose-300 text-rose-700")}
                                onClick={() => {
                                  setConfirmId(null);
                                  void act(r.id, () => deleteAiDocument(r.id));
                                }}
                              >
                                Ya, hapus
                              </button>
                              <button type="button" className={adminGhostBtn} onClick={() => setConfirmId(null)}>
                                Batal
                              </button>
                            </span>
                          ) : (
                            <button type="button" className={adminGhostBtn} disabled={busyId === r.id} onClick={() => setConfirmId(r.id)}>
                              Hapus
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
