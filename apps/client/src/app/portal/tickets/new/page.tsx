"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Info, Send, Ban, Loader2 } from "lucide-react";
import RichTextEditor from "@/components/portal/RichTextEditor";
import AttachmentPicker from "@/components/portal/AttachmentPicker";
import { useUploadQueue } from "@/hooks/useUploadQueue";
import { missingUploadIds } from "@/lib/uploads";

import ProjectSelect, { projectError } from "@/components/portal/ProjectSelect";
import { getPortalProjects, type PortalProject } from "@/lib/projects";
import { apiFetch } from "@/lib/api";
import { CATEGORY_OPTIONS } from "@/lib/ticket-labels";
import { cn } from "@/lib/utils";
import { KbSuggestions } from "@/components/portal/KbSuggestions";
import PicField from "@/components/portal/PicField";
import CreateTicketAssistant from "@/components/assistant/CreateTicketAssistant";
import { getAiCapabilities, type TicketDraft } from "@/lib/assistant";
import CreateTicketSteps from "@/components/portal/ticket/CreateTicketSteps";

/** Uraian draf AI (teks biasa) → HTML editor: setiap baris jadi paragraf, di-escape. */
function draftToHtml(text: string): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  return lines.length ? lines.map((l) => `<p>${esc(l)}</p>`).join("") : "<p></p>";
}

type Me = {
  id: number;
  master_role_id?: number | null;
  master_role?: string | null;
  email?: string | null;
  name?: string | null;
};

type InventoryItem = {
  id: number;
  name: string;
};

type TeamLead = {
  id: number;
  name: string;
  email: string;
  team_group_name?: string | null;
};

/* ─── Helpers ─────────────────────────────────────────────────────────── */

function initials(name?: string | null): string {
  return (
    String(name ?? "")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("") || "U"
  );
}

const inputCls =
  "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 " +
  "placeholder-slate-400 transition focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30";

/* ─── Sub-components ──────────────────────────────────────────────────── */

function Field({
  label,
  htmlFor,
  required,
  children,
}: {
  label: string;
  htmlFor?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-semibold text-[var(--k-ink)]">
        {label}
        {required && <span className="text-[var(--k-signal)]"> *</span>}
      </label>
      {children}
    </div>
  );
}

/** Nilai yang dikirim ke API tetap low|normal|high (redesign §6.6). */
const PRIORITIES = [
  { value: "low", label: "Rendah" },
  { value: "normal", label: "Normal" },
  { value: "high", label: "Tinggi" },
] as const;

function PriorityButtons({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div role="group" aria-label="Prioritas" className="grid grid-cols-3 gap-2">
      {PRIORITIES.map((p) => {
        const active = value === p.value;
        return (
          <button
            key={p.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(p.value)}
            className={cn(
              "h-10 rounded-[10px] border text-sm font-semibold transition-colors",
              active
                ? p.value === "high"
                  ? "border-[var(--k-signal)] bg-[var(--k-signal)] text-white"
                  : "border-[var(--k-petrol)] bg-[var(--k-petrol)] text-white"
                : "border-[var(--k-line)] bg-white text-[var(--k-ink)] hover:bg-[var(--k-paper)]",
            )}
          >
            {p.label}
          </button>
        );
      })}
    </div>
  );
}

function SubmittingOverlay() {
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
          <p className="text-sm font-semibold text-slate-900">Submitting ticket…</p>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Please wait. Do not refresh / click Submit again.
        </p>
      </div>
    </div>
  );
}

/* ─── Page ────────────────────────────────────────────────────────────── */

export default function CreateTicketPage() {
  const router = useRouter();

  const [checkingRole, setCheckingRole] = useState(true);
  const [roleBlocked, setRoleBlocked] = useState(false);
  const [isSuperadmin, setIsSuperadmin] = useState(false);

  // Logged as
  const [meEmail, setMeEmail] = useState<string>("-");
  const [meName, setMeName] = useState<string>("");

  // Minimal fields
  const [subject, setSubject] = useState("");
  // Saran artikel KB (fitur 12): "Masalah saya selesai" menyembunyikan form tanpa membuang isian.
  const [solved, setSolved] = useState(false);

  // Asisten AI (G4 fitur 23): bila nyala, formulir baru dibuka setelah customer memilih.
  const [assistantOn, setAssistantOn] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [assistantConversationId, setAssistantConversationId] = useState<number | null>(null);
  const [fromChatId, setFromChatId] = useState<number | null>(null);
  const [draftNote, setDraftNote] = useState("");
  const [category, setCategory] = useState("");
  const [inventoryItemId, setInventoryItemId] = useState<number | "">("");
  const [priority, setPriority] = useState("normal");
  const [requestedDate, setRequestedDate] = useState("");

  // Optional fields
  const [version, setVersion] = useState("");
  const [buildNo, setBuildNo] = useState("");
  const [patchNo, setPatchNo] = useState("");
  const [moduleName, setModuleName] = useState("");
  const [errorCode, setErrorCode] = useState("");
  // Proyek dipilih dari data proyek organisasi (paket penugasan, fitur 12).
  const [projects, setProjects] = useState<PortalProject[]>([]);
  const [projectId, setProjectId] = useState<number | null>(null);
  const [severity, setSeverity] = useState("N/A");
  const [expectedDate, setExpectedDate] = useState("");

  // Description ONLY
  const [descriptionHtml, setDescriptionHtml] = useState("<p></p>");

  // Attachments
  // Lampiran diunggah begitu dipilih (fitur 8 Persentase upload).
  const uploads = useUploadQueue();

  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);

  // Divisi (team PIC master product) dari produk terpilih — hanya untuk ditampilkan;
  // PIC dipilih server saat tiket dibuat (paket penugasan).
  const [handlerLoading, setHandlerLoading] = useState(false);
  const [handlerTeamName, setHandlerTeamName] = useState<string>("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  // ✅ Guard: viriyastaff (role 2) tidak boleh create ticket
  useEffect(() => {
    let alive = true;

    async function checkRole() {
      try {
        setCheckingRole(true);

        const meRes = await apiFetch<any>("/auth/me");
        const me = (meRes?.user ?? meRes?.data ?? meRes ?? null) as Me | null;

        if (!alive) return;

        setMeEmail(me?.email ?? "-");
        setMeName(me?.name ?? "");

        const roleId = (me?.master_role_id ?? null) as number | null;

        // master_roles: 1 superadmin, 2 viriyastaff, 3 custstaff
        setIsSuperadmin(roleId === 1);
        if (roleId === 2) {
          setRoleBlocked(true);
          setTimeout(() => {
            router.replace("/portal/tickets");
          }, 300);
        }
      } catch {
        if (!alive) return;
        setMeEmail("-");
      } finally {
        if (!alive) return;
        setCheckingRole(false);
      }
    }

    checkRole();
    return () => {
      alive = false;
    };
  }, [router]);

  useEffect(() => {
    let alive = true;
    getPortalProjects()
      .then((rows) => alive && setProjects(rows))
      .catch(() => alive && setProjects([]));
    return () => {
      alive = false;
    };
  }, []);

  // Asisten AI: hanya bila nyala untuk organisasi customer. `?percakapan=` = datang dari floating chat.
  useEffect(() => {
    let alive = true;
    const fromChat = Number(new URLSearchParams(window.location.search).get("percakapan"));
    if (Number.isFinite(fromChat) && fromChat > 0) setFromChatId(fromChat);
    getAiCapabilities()
      .then((c) => alive && setAssistantOn(Boolean(c.assistant)))
      .catch(() => alive && setAssistantOn(false));
    return () => {
      alive = false;
    };
  }, []);

  function openAssistantForm(draft: TicketDraft | null, conversationId: number | null, draftFailed: boolean) {
    setAssistantConversationId(conversationId);
    if (draft) {
      setSubject(draft.subject);
      setDescriptionHtml(draftToHtml(draft.description));
      if (draft.inventory_item_id) setInventoryItemId(draft.inventory_item_id);
    }
    setDraftNote(draftFailed ? "Draf otomatis gagal dibuat, silakan isi formulir." : "");
    setFormOpen(true);
  }

  useEffect(() => {
    async function loadProducts() {
      try {
        setLoadingProducts(true);
        const res = await apiFetch<{ data: InventoryItem[] }>("/portal/inventory-items");
        setInventoryItems(res?.data ?? []);
      } catch (e: any) {
        console.error("Gagal load inventory items", e?.message);
      } finally {
        setLoadingProducts(false);
      }
    }
    loadProducts();
  }, []);

  // Divisi REAKTIF ke Produk: resolve team PIC produk terpilih.
  // Reset tiap Produk berubah. Produk kosong → tidak fetch.
  useEffect(() => {
    setHandlerTeamName("");

    if (!inventoryItemId) {
      setHandlerLoading(false);
      return;
    }

    let alive = true;
    async function resolveHandler() {
      try {
        setHandlerLoading(true);
        const res = await apiFetch<{
          data: { team_group_id: number; team_group_name: string; lead: TeamLead | null } | null;
        }>(`/portal/product-team-lead?inventory_item_id=${inventoryItemId}`);
        if (!alive) return;
        const data = res?.data ?? null;
        setHandlerTeamName(data?.team_group_name ?? "");
      } catch (e: any) {
        if (!alive) return;
        console.error("Gagal resolve divisi", e?.message);
        setHandlerTeamName("");
      } finally {
        if (alive) setHandlerLoading(false);
      }
    }
    resolveHandler();
    return () => {
      alive = false;
    };
  }, [inventoryItemId]);

  // ✅ Lock scroll saat submitting (biar halaman benar-benar "terkunci")
  useEffect(() => {
    if (!submitting) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [submitting]);

  async function submit() {
    setError("");

    if (roleBlocked) return;

    // ✅ anti double submit (kalau user klik 2x / spam klik)
    if (submitting) return;

    // Kirim hanya setelah semua lampiran selesai terunggah.
    if (!uploads.ready) return;

    if (!subject.trim()) return setError("Judul wajib diisi.");
    if (!category.trim()) return setError("Kategori wajib dipilih.");
    if (!inventoryItemId) return setError("Produk wajib dipilih.");
    const projectMsg = projectError(projects, projectId);
    if (projectMsg) return setError(projectMsg);

    const stripped = descriptionHtml.replace(/<[^>]*>/g, "").trim();
    if (!stripped) return setError("Uraian masalah wajib diisi.");

    const selectedProductName = inventoryItems.find((p) => p.id === inventoryItemId)?.name ?? "";

    try {
      setSubmitting(true);

      const fd = new FormData();
      fd.append("subject", subject);
      fd.append("category", category);
      if (selectedProductName) fd.append("product_type", selectedProductName);
      fd.append("inventory_item_id", String(inventoryItemId));
      fd.append("priority", priority.toLowerCase());
      fd.append("requested_resolution_date", requestedDate);
      fd.append("expected_date", expectedDate);
      fd.append("version", version);
      fd.append("build_no", buildNo);
      fd.append("patch_no", patchNo);
      fd.append("module", moduleName);
      fd.append("error_code", errorCode);
      if (projectId) fd.append("project_id", String(projectId));
      fd.append("severity", severity);
      // PIC dipilih server (paket penugasan) — assigned_to tidak dikirim lagi.
      fd.append("description_html", descriptionHtml);
      if (assistantConversationId) fd.append("assistant_conversation_id", String(assistantConversationId));

      uploads.uploadIds.forEach((id) => fd.append("upload_ids[]", String(id)));

      // Lampiran sedang ditautkan: jangan dihapus kalau halaman ditinggal.
      uploads.hold(true);

      const res = await fetch("/api/tickets", {
        method: "POST",
        body: fd,
      });

      if (!res.ok) {
        const msg = await res.text().catch(() => "");
        let message = msg;
        try {
          const body = JSON.parse(msg);
          message = body?.message || msg;
          // Lampiran kedaluwarsa di server: tandai gagal supaya Coba lagi mengunggah ulang.
          uploads.markMissing(missingUploadIds(body));
        } catch {}
        throw new Error(message || `Submit gagal (status ${res.status})`);
      }

      // Tiket sukses dibuat. Cek apakah ada peringatan lampiran gagal upload.
      const json = await res.json().catch(() => null);
      if (json?.attachment_warning) {
        // Tiket TETAP terbuat (tidak duplikat). Beri tahu user lalu arahkan
        // ke daftar tiket supaya bisa upload ulang di halaman detail.
        alert(json.attachment_warning);
      }

      // ✅ SENGAJA tidak setSubmitting(false) di sini.
      // Biar overlay tetap tampil sampai user pindah halaman (anti dobel submit).
      router.push("/portal/tickets");
      router.refresh();
      return;
    } catch (e: any) {
      uploads.hold(false);
      setError(e?.message ?? "Submit gagal");
      setSubmitting(false); // ✅ unlock kalau gagal saja
    }
  }

  if (checkingRole) {
    return (
      <div className="flex items-center gap-2 py-10 text-sm text-slate-500">
        <Loader2 className="size-4 animate-spin" /> Memeriksa akses…
      </div>
    );
  }

  if (roleBlocked) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700">
        <div className="flex items-start gap-3">
          <Ban className="mt-0.5 size-4 shrink-0" />
          <span>
            Forbidden: viriyastaff tidak dapat membuat ticket. Mengalihkan ke Ticket History…
          </span>
        </div>
      </div>
    );
  }

  const formHidden = solved || (assistantOn && !formOpen);

  return (
    <>
      {submitting && <SubmittingOverlay />}

      <div className={cn("mx-auto max-w-6xl pb-24", submitting && "pointer-events-none select-none")}>
        {/* Judul halaman (redesign §6.6) */}
        <nav aria-label="Remah roti" className="text-sm text-[var(--k-muted)]">
          <Link href="/portal/tickets" className="font-semibold text-[var(--k-petrol)] hover:underline">
            Tiket saya
          </Link>{" "}
          / Buat tiket
        </nav>
        <h1 className="mt-2 text-[40px] font-extrabold leading-[1.05] tracking-[-0.035em] text-[var(--k-ink)]">Buat tiket</h1>

        {/* Langkah hanya bila Sala nyala untuk organisasi; tanpa Sala formulir langsung tampil. */}
        {assistantOn && <CreateTicketSteps active={formOpen || solved ? 2 : 1} />}

        {solved && (
          <div className="mt-6 space-y-3 rounded-[14px] border border-[var(--k-petrol)] bg-[var(--k-petrol-2)] p-6 text-sm text-[var(--k-ink)]">
            <p className="font-semibold">Senang masalahnya sudah selesai. Tiket tidak dibuat.</p>
            <button
              type="button"
              onClick={() => {
                setSolved(false);
                // Dari kotak Asisten: kembali langsung ke formulir, bukan ke kotak Asisten lagi.
                if (assistantOn) setFormOpen(true);
              }}
              className="rounded-[10px] border border-[var(--k-petrol)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--k-petrol)] hover:bg-[var(--k-paper)]"
            >
              Kembali ke form
            </button>
          </div>
        )}

        {assistantOn && !formOpen && !solved && (
          <div className="mt-6">
            <CreateTicketAssistant
              initialConversationId={fromChatId}
              autoDraft={fromChatId !== null}
              onUseForm={openAssistantForm}
              onSolved={() => setSolved(true)}
            />
          </div>
        )}

        <div className={cn("mt-6 space-y-5", formHidden && "hidden")}>
          {draftNote && (
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              <Info className="mt-0.5 size-4 shrink-0" />
              <span>{draftNote}</span>
            </div>
          )}

          {!assistantOn && (
            <p className="text-sm text-[var(--k-muted)]">
              Cek{" "}
              <Link href="/portal/tutorial" className="font-semibold text-[var(--k-petrol)] hover:underline">
                Pengetahuan
              </Link>{" "}
              dulu, mungkin solusinya sudah tersedia tanpa perlu membuat tiket.
            </p>
          )}

          {error && (
            <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              <Ban className="mt-0.5 size-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
            {/* Kolom kiri: isi masalah */}
            <div className="min-w-0 space-y-6">
              <Field label="Judul" htmlFor="ticket-subject" required>
                <input
                  id="ticket-subject"
                  className={inputCls}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Ringkasan singkat masalah Anda"
                />
                {/* Saran KB lama tidak ditampilkan bila Asisten aktif: customer sudah ditawari jawaban oleh Asisten. */}
                {!assistantOn && <KbSuggestions subject={subject} onSolved={() => setSolved(true)} />}
              </Field>

              <div>
                <p className="mb-1.5 text-sm font-semibold text-[var(--k-ink)]">
                  Uraian masalah <span className="text-[var(--k-signal)]">*</span>
                </p>
                <RichTextEditor value={descriptionHtml} onChange={setDescriptionHtml} compact />
              </div>

              <div>
                <p className="mb-1.5 text-sm font-semibold text-[var(--k-ink)]">Lampiran</p>
                <p className="mb-2 text-xs text-[var(--k-muted)]">Maks 5 file, 10MB / file</p>
                <AttachmentPicker queue={uploads} disabled={submitting} />
              </div>
            </div>

            {/* Kolom kanan: data tiket */}
            <div className="space-y-4 rounded-[14px] border border-[var(--k-line)] bg-white p-5">
              <Field label="Produk" htmlFor="ticket-product" required>
                <select
                  id="ticket-product"
                  className={inputCls}
                  value={inventoryItemId}
                  onChange={(e) => setInventoryItemId(e.target.value ? Number(e.target.value) : "")}
                  disabled={loadingProducts}
                >
                  <option value="">— Pilih produk —</option>
                  {inventoryItems.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Kategori" htmlFor="ticket-category" required>
                <select id="ticket-category" className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="">— Pilih kategori —</option>
                  {CATEGORY_OPTIONS.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </Field>

              <div>
                <p className="mb-1.5 text-sm font-semibold text-[var(--k-ink)]">Proyek</p>
                <ProjectSelect projects={projects} value={projectId} onChange={setProjectId} className={inputCls} />
              </div>

              <div>
                <p className="mb-1.5 text-sm font-semibold text-[var(--k-ink)]">Prioritas</p>
                <PriorityButtons value={priority} onChange={setPriority} />
              </div>

              {/* PIC dipilih otomatis oleh server (fitur 9); nama divisi hanya untuk superadmin (revisi B13). */}
              <div>
                <p className="mb-1.5 text-sm font-semibold text-[var(--k-ink)]">Ditangani</p>
                <PicField hasProduct={Boolean(inventoryItemId)} loading={handlerLoading} teamName={handlerTeamName} showTeam={isSuperadmin} />
              </div>

              <div>
                <p className="mb-1.5 text-sm font-semibold text-[var(--k-ink)]">Pelapor</p>
                <div className="flex h-10 items-center gap-2 rounded-lg border border-[var(--k-line)] bg-[var(--k-paper)] px-3">
                  <div className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--k-petrol)] text-[10px] font-bold text-white">
                    {initials(meName)}
                  </div>
                  <span className="truncate text-sm font-medium text-[var(--k-ink)]">{meName || "Anda"}</span>
                  <span className="text-xs text-[var(--k-muted)]">· otomatis</span>
                </div>
              </div>

              {/* Isian teknis lama tetap ada, dilipat supaya formulir ringkas. */}
              <details className="group border-t border-[var(--k-line)] pt-4">
                <summary className="cursor-pointer text-sm font-semibold text-[var(--k-petrol)]">Detail tambahan (opsional)</summary>
                <div className="mt-4 space-y-4">
                  <Field label="Versi" htmlFor="ticket-version">
                    <input id="ticket-version" className={inputCls} value={version} onChange={(e) => setVersion(e.target.value)} />
                  </Field>
                  <Field label="Build No" htmlFor="ticket-build">
                    <input id="ticket-build" className={inputCls} value={buildNo} onChange={(e) => setBuildNo(e.target.value)} />
                  </Field>
                  <Field label="Patch No" htmlFor="ticket-patch">
                    <input id="ticket-patch" className={inputCls} value={patchNo} onChange={(e) => setPatchNo(e.target.value)} />
                  </Field>
                  <Field label="Modul" htmlFor="ticket-module">
                    <input id="ticket-module" className={inputCls} value={moduleName} onChange={(e) => setModuleName(e.target.value)} />
                  </Field>
                  <Field label="Kode error" htmlFor="ticket-error-code">
                    <input id="ticket-error-code" className={inputCls} value={errorCode} onChange={(e) => setErrorCode(e.target.value)} />
                  </Field>
                  <Field label="Tanggal diharapkan selesai" htmlFor="ticket-requested-date">
                    <input
                      id="ticket-requested-date"
                      type="date"
                      className={inputCls}
                      value={requestedDate}
                      onChange={(e) => setRequestedDate(e.target.value)}
                    />
                  </Field>
                  <Field label="Expected Date (PS)" htmlFor="ticket-expected-date">
                    <input
                      id="ticket-expected-date"
                      type="date"
                      className={inputCls}
                      value={expectedDate}
                      onChange={(e) => setExpectedDate(e.target.value)}
                    />
                  </Field>
                </div>
              </details>
            </div>
          </div>
        </div>
      </div>

      {/* Sticky action bar */}
      <div
        className={cn(
          "sticky bottom-0 z-20 -mx-4 mt-5 border-t border-[var(--k-line)] bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8",
          submitting && "pointer-events-none select-none",
          formHidden && "hidden"
        )}
      >
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[var(--k-muted)]">
            <span className="text-[var(--k-signal)]">*</span> wajib diisi
          </p>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => router.push("/portal/tickets")}
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-[10px] px-4 py-2 text-sm font-medium text-[var(--k-muted)] transition-colors hover:bg-[var(--k-paper)] disabled:opacity-60"
            >
              Batal
            </button>

            <button
              type="button"
              onClick={() => submit()}
              disabled={submitting || !uploads.ready}
              className="inline-flex items-center gap-2 rounded-[10px] bg-[var(--k-petrol)] px-5 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" /> Mengirim…
                </>
              ) : uploads.pending > 0 ? (
                <>
                  <Loader2 className="size-4 animate-spin" /> Menunggu lampiran…
                </>
              ) : (
                <>
                  <Send className="size-4" /> Kirim tiket
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
