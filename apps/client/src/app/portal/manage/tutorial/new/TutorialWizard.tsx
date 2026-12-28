"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Save,
  Send,
  UploadCloud,
  Loader2,
  Ban,
  Lock,
  CheckCircle2,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import ArticleBody from "@/components/portal/ArticleBody";
import RichTextEditor from "@/components/portal/RichTextEditor";
import { useClientSession } from "@/hooks/useClientSession";
import { cn } from "@/lib/utils";
import { Stepper, type Step, type StepState } from "@/components/ui/Stepper";

type Product = { id: number; name: string };
type MasterProductsResp = { data: Product[] };

type BusyAction = null | "next" | "submit" | "publish";

type StepMeta = { id: string; label: string; desc: string; covers: string[] };

const STEP_META: StepMeta[] = [
  {
    id: "basics",
    label: "Produk & Judul",
    desc: "Pilih produk terkait dan beri judul artikel.",
    covers: ["Pilih produk terkait", "Tulis judul artikel"],
  },
  {
    id: "content",
    label: "Konten",
    desc: "Tulis isi artikel dengan editor.",
    covers: ["Tulis isi artikel", "Sisipkan gambar, tabel, atau kotak catatan"],
  },
  {
    id: "review",
    label: "Tinjau",
    desc: "Periksa pratinjau sebelum diajukan.",
    covers: ["Periksa pratinjau", "Ajukan tinjauan atau terbitkan"],
  },
];

const STEPS: Step[] = STEP_META.map((s) => ({ id: s.id, label: s.label }));

// Styling render body_html — disamakan dengan halaman detail tutorial ([slug])
// agar preview di Step Review tampil identik dengan hasil akhir.
const PROSE =
  "text-sm leading-relaxed text-slate-800 " +
  "[&_h1]:mt-4 [&_h1]:mb-2 [&_h1]:text-xl [&_h1]:font-bold [&_h1]:text-slate-900 " +
  "[&_h2]:mt-4 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:text-slate-900 " +
  "[&_h3]:mt-3 [&_h3]:mb-1.5 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:text-slate-900 " +
  "[&_p]:my-2 " +
  "[&_ul]:list-disc [&_ul]:pl-6 [&_ul]:my-2 " +
  "[&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:my-2 " +
  "[&_li]:my-1 " +
  "[&_blockquote]:border-l-4 [&_blockquote]:border-slate-200 [&_blockquote]:pl-3 [&_blockquote]:text-slate-600 " +
  "[&_pre]:bg-slate-50 [&_pre]:border [&_pre]:border-slate-200 [&_pre]:rounded [&_pre]:p-3 [&_pre]:overflow-auto " +
  "[&_code]:bg-slate-50 [&_code]:px-1 [&_code]:rounded " +
  "[&_a]:text-teal-600 [&_a]:underline " +
  "[&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-slate-200 [&_th]:p-2 [&_td]:border [&_td]:border-slate-200 [&_td]:p-2 " +
  "[&_img]:max-w-full [&_img]:h-auto [&_img]:rounded [&_img]:my-2";

function SubmittingOverlay({ action }: { action: BusyAction }) {
  const text =
    action === "next"
      ? "Menyimpan draf…"
      : action === "submit"
      ? "Mengajukan tinjauan…"
      : action === "publish"
      ? "Menerbitkan…"
      : "Memproses…";

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/30 backdrop-blur-sm"
      aria-busy="true"
      aria-live="polite"
      role="status"
    >
      <div className="w-[360px] rounded-2xl border border-slate-200 bg-white px-6 py-5 shadow-2xl">
        <div className="flex items-center gap-3">
          <Loader2 className="size-5 animate-spin text-teal-600" />
          <p className="text-sm font-semibold text-slate-900">{text}</p>
        </div>
        <p className="mt-1 text-xs text-slate-500">Tunggu sebentar. Jangan muat ulang halaman atau klik lagi.</p>
      </div>
    </div>
  );
}

function Panel({
  title,
  children,
  className = "",
}: {
  title?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("rounded-2xl border border-slate-200 bg-white p-5 shadow-sm", className)}>
      {title && (
        <h3 className="mb-3 text-xs font-bold uppercase tracking-widest text-teal-600">{title}</h3>
      )}
      {children}
    </div>
  );
}

function InfoCard({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
      <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{label}</p>
      <p className="mt-1 text-sm font-semibold text-slate-900">{value}</p>
    </div>
  );
}

const inputCls =
  "h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 " +
  "placeholder-slate-400 transition focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30 disabled:opacity-60";

/**
 * Mode "Tutorial": wizard 3 step (Produk & Judul → Konten → Review).
 * Header & navigasi mode diatur oleh container (page.tsx).
 */
export default function TutorialWizard() {
  const router = useRouter();
  const { perms } = useClientSession();

  const [stepIndex, setStepIndex] = useState(0);

  const [loadingMeta, setLoadingMeta] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState<BusyAction>(null);
  const [error, setError] = useState("");

  const [products, setProducts] = useState<Product[]>([]);
  const [productId, setProductId] = useState<number | "">("");

  const [title, setTitle] = useState("");
  const [bodyHtml, setBodyHtml] = useState<string>("<p></p>");

  // id draft setelah tercipta (null = belum disimpan ke DB)
  const [articleId, setArticleId] = useState<number | null>(null);

  const isFullAccess = useMemo(() => {
    return perms.canCreate && perms.canReview && perms.canPublish;
  }, [perms.canCreate, perms.canReview, perms.canPublish]);

  const canSubmitReview = useMemo(() => {
    return perms.canCreate && !isFullAccess;
  }, [perms.canCreate, isFullAccess]);

  const canPublishNow = useMemo(() => {
    return isFullAccess;
  }, [isFullAccess]);

  const productName = useMemo(() => {
    if (productId === "") return null;
    return products.find((p) => p.id === productId)?.name ?? null;
  }, [productId, products]);

  // Status tiap step untuk Stepper: Review (index 2) LOCKED selama draft belum tersimpan.
  const statuses = useMemo<StepState[]>(() => {
    return STEPS.map((_, i) => {
      if (i < stepIndex) return "done";
      if (i === stepIndex) return "active";
      if (i === 2 && articleId === null) return "locked";
      return "todo";
    });
  }, [stepIndex, articleId]);

  async function loadMeta() {
    setLoadingMeta(true);
    setError("");
    try {
      const json = await apiFetch<MasterProductsResp>("/portal/master-products");
      setProducts(json?.data ?? []);
    } catch (e: any) {
      setProducts([]);
      setError(e?.message ?? "Gagal memuat daftar produk.");
    } finally {
      setLoadingMeta(false);
    }
  }

  useEffect(() => {
    loadMeta();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Lock scroll saat saving (mirip ticket)
  useEffect(() => {
    if (!saving) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [saving]);

  if (!perms.canCreate) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Anda tidak punya akses ke halaman ini</h2>
        <p className="mt-2 text-sm text-slate-600">Anda belum diberi izin menulis artikel. Hubungi admin Kosalla kalau perlu.</p>
      </div>
    );
  }

  const productLocked = articleId !== null;

  // Step 0 → 1: hanya validasi produk + judul (belum ada API).
  const handleNextFromBasics = () => {
    setError("");
    if (productId === "") return setError("Produk wajib dipilih.");
    if (!title.trim()) return setError("Judul wajib diisi.");
    setStepIndex(1);
  };

  // Step 1 → 2: draft lahir di sini (store butuh product+title+body — sudah lengkap),
  // atau di-update via PUT bila draft sudah pernah tercipta (kembali-maju antar step).
  const handleNextFromContent = async () => {
    if (saving) return;
    setError("");
    if (!bodyHtml || bodyHtml.trim() === "<p></p>") return setError("Isi artikel masih kosong.");

    setSaving(true);
    setBusyAction("next");
    try {
      if (articleId === null) {
        const created: any = await apiFetch("/portal/user-articles", {
          method: "POST",
          body: JSON.stringify({
            product_id: productId,
            title: title.trim(),
            body_html: bodyHtml,
          }),
        });
        const id = created?.id ?? created?.data?.id;
        if (!id) throw new Error("Artikel tersimpan, tetapi server tidak mengirim nomornya. Cek daftar artikel.");
        setArticleId(Number(id));
      } else {
        // product_id tidak dikirim — tidak bisa diubah via PUT (terkunci, lihat UI).
        await apiFetch(`/portal/user-articles/${articleId}`, {
          method: "PUT",
          body: JSON.stringify({ title: title.trim(), body_html: bodyHtml }),
        });
      }
      setStepIndex(2);
    } catch (e: any) {
      setError(e?.message ?? "Gagal menyimpan draf.");
    } finally {
      setSaving(false);
      setBusyAction(null);
    }
  };

  // Step Review: simpan sebagai draft & keluar. Artikel sudah ter-store di Step Konten.
  const handleSaveDraftAndExit = () => {
    if (saving) return;
    router.push("/portal/manage/tutorial");
    router.refresh();
  };

  const handleSubmitReview = async () => {
    if (saving || !articleId) return;
    setSaving(true);
    setBusyAction("submit");
    setError("");
    try {
      await apiFetch(`/portal/user-articles/${articleId}/submit-review`, { method: "POST" });
      router.push("/portal/manage/tutorial");
      router.refresh();
    } catch (e: any) {
      setError(e?.message ?? "Gagal mengajukan tinjauan.");
      setSaving(false);
      setBusyAction(null);
    }
  };

  const handlePublish = async () => {
    if (saving || !articleId) return;
    setSaving(true);
    setBusyAction("publish");
    setError("");
    try {
      await apiFetch(`/portal/user-articles/${articleId}/publish`, { method: "POST" });
      router.push("/portal/manage/tutorial");
      router.refresh();
    } catch (e: any) {
      setError(e?.message ?? "Gagal menerbitkan artikel.");
      setSaving(false);
      setBusyAction(null);
    }
  };

  const meta = STEP_META[stepIndex];

  return (
    <>
      {saving && <SubmittingOverlay action={busyAction} />}

      <div className={cn("space-y-5", saving && "pointer-events-none select-none")}>
        {/* Stepper */}
        <Panel>
          <Stepper steps={STEPS} currentIndex={stepIndex} statuses={statuses} />
        </Panel>

        {/* STEP DETAIL */}
        <div>
          <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Langkah ini</p>
          <h2 className="mt-1 text-lg font-bold text-slate-900">{meta.label}</h2>
          <p className="mt-0.5 text-sm text-slate-500">{meta.desc}</p>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <Ban className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* WORK ON THIS STEP */}
        <Panel title="Kerjakan langkah ini">
          {/* ---- STEP 0: PRODUK & JUDUL ---- */}
          {stepIndex === 0 && (
            <div className="space-y-4">
              <div>
                <label htmlFor="tw-product" className="text-sm font-medium text-slate-700">Produk</label>
                <select
                  id="tw-product"
                  className={cn(inputCls, "mt-1")}
                  value={productId === "" ? "" : String(productId)}
                  onChange={(e) => setProductId(e.target.value ? Number(e.target.value) : "")}
                  disabled={loadingMeta || saving || productLocked}
                >
                  <option value="">Pilih produk</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                {productLocked ? (
                  <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-slate-500">
                    <Lock className="size-3.5" />
                    Produk tidak bisa diubah setelah draf dibuat. Untuk produk lain, tulis artikel baru.
                  </p>
                ) : (
                  products.length === 0 &&
                  !loadingMeta && (
                    <p className="mt-2 text-xs text-red-600">
                      Daftar produk kosong. Hubungi admin Kosalla.
                    </p>
                  )
                )}
              </div>

              <div>
                <label htmlFor="tw-title" className="text-sm font-medium text-slate-700">Judul</label>
                <input
                  id="tw-title"
                  className={cn(inputCls, "mt-1")}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Cara cek versi Tibero"
                  disabled={saving}
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleNextFromBasics}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-teal-700"
                >
                  Lanjut ke Konten
                  <ArrowRight className="size-4" />
                </button>
              </div>
            </div>
          )}

          {/* ---- STEP 1: KONTEN ---- */}
          {stepIndex === 1 && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-2">
                <RichTextEditor value={bodyHtml} onChange={setBodyHtml} />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setStepIndex(0)}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 disabled:opacity-60"
                >
                  <ArrowLeft className="size-4" />
                  Kembali
                </button>
                <button
                  type="button"
                  onClick={handleNextFromContent}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-teal-700 disabled:opacity-60"
                >
                  {saving && busyAction === "next" ? "Menyimpan…" : "Lanjut ke Tinjau"}
                  <ArrowRight className="size-4" />
                </button>
              </div>
            </div>
          )}

          {/* ---- STEP 2: REVIEW ---- */}
          {stepIndex === 2 && (
            <div className="space-y-4">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  {productName && (
                    <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700">
                      {productName}
                    </span>
                  )}
                  {articleId && (
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-500">
                      Draf #{articleId}
                    </span>
                  )}
                </div>
                <h2 className="text-xl font-bold leading-snug text-slate-900">{title}</h2>
                <hr className="border-slate-100" />
                <ArticleBody html={bodyHtml} className={PROSE} />
              </div>

              <hr className="border-slate-100" />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-500">
                  {isFullAccess ? (
                    <>
                      Izin Anda lengkap: artikel bisa langsung diterbitkan tanpa menunggu peninjau.
                    </>
                  ) : (
                    <>Artikel bisa diterbitkan setelah disetujui peninjau.</>
                  )}
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStepIndex(1)}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 disabled:opacity-60"
                  >
                    <ArrowLeft className="size-4" />
                    Kembali
                  </button>

                  <button
                    type="button"
                    onClick={handleSaveDraftAndExit}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 disabled:opacity-60"
                  >
                    <Save className="size-4" />
                    Simpan sebagai draf
                  </button>

                  {canSubmitReview && (
                    <button
                      type="button"
                      onClick={handleSubmitReview}
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-teal-700 disabled:opacity-60"
                    >
                      <Send className="size-4" />
                      {saving && busyAction === "submit" ? "Mengajukan…" : "Ajukan tinjauan"}
                    </button>
                  )}

                  {canPublishNow && (
                    <button
                      type="button"
                      onClick={handlePublish}
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-teal-700 disabled:opacity-60"
                    >
                      <UploadCloud className="size-4" />
                      {saving && busyAction === "publish" ? "Menerbitkan…" : "Terbitkan"}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </Panel>

        {/* WHAT THIS STEP COVERS */}
        <Panel title="Yang dikerjakan di langkah ini">
          <ul className="space-y-2">
            {meta.covers.map((c) => (
              <li key={c} className="flex items-center gap-2 text-sm text-slate-700">
                <CheckCircle2 className="size-4 shrink-0 text-teal-500" />
                {c}
              </li>
            ))}
          </ul>
        </Panel>

        {/* STATUS CARDS */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <InfoCard label="Status" value="Draf" />
          <InfoCard
            label="Tersimpan"
            value={articleId ? `#${articleId} tersimpan` : "Belum"}
          />
          <InfoCard
            label="Penyelesaian"
            value={articleId ? "Siap diajukan" : "Belum siap"}
          />
        </div>
      </div>
    </>
  );
}
