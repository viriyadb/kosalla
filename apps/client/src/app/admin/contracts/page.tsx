"use client";

import { LIST_SURFACE } from "@/lib/surface";
import { useEffect, useMemo, useRef, useState } from "react";
import { CircleCheck, Clock, FileText } from "lucide-react";
import { getOrganizations } from "@/lib/organizations";
import {
  createContract,
  deleteContract,
  getContracts,
  renewStartDate,
  updateContract,
  type AttentionRow,
} from "@/lib/contracts";
import { PageHead, StatCard, SectionCard, Field, TruncatedNote, adminInput, adminPrimaryBtn, adminGhostBtn } from "@/components/admin/ui";
import { contractDisplayStatus, type ContractDisplayStatus } from "@/lib/contract-status";
import { fieldErrors } from "@/lib/http-error";
import { SlideOver } from "@/components/admin/SlideOver";
import { cn } from "@/lib/utils";
import ContractAttentionList from "@/components/admin/ContractAttentionList";

type ContractStatus = "active" | "expired" | "terminated";

const STATUS: Record<ContractStatus, { label: string; cls: string }> = {
  active: { label: "Aktif", cls: "bg-[var(--k-petrol-2)] text-[var(--k-petrol)]" },
  expired: { label: "Habis", cls: "bg-[#fbe9e5] text-[#8f2a18]" },
  terminated: { label: "Dihentikan", cls: "bg-slate-100 text-slate-700" },
};

/** Lencana di daftar: status di atas + "Belum mulai", yang hanya tampilan. */
const BADGE: Record<ContractDisplayStatus, { label: string; cls: string }> = {
  ...STATUS,
  upcoming: { label: "Belum mulai", cls: "bg-slate-100 text-slate-700" },
};

/** Nilai yang dikirim ke API tetap active/expired/terminated; hanya labelnya yang Indonesia. */
const statusOptions = (Object.keys(STATUS) as ContractStatus[]).map((s) => (
  <option key={s} value={s}>
    {STATUS[s].label}
  </option>
));

type Org = { id: number; name: string };
type ContractRow = {
  id: number;
  organization_id: number;
  contract_number: string;
  start_date: string;
  end_date: string;
  status: ContractStatus;
  reminder_days_before_end: number;
  notes?: string | null;
  organization?: Org;
};

function fmtDateHuman(iso?: string) {
  if (!iso) return "-";
  try {
    return new Date(iso).toLocaleDateString("id-ID", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

const CHECK_FIELDS = "Periksa isian yang ditandai.";
const REMINDER_REQUIRED = "Hari pengingat wajib diisi.";

export default function ContractsPage() {
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [orgsReady, setOrgsReady] = useState(false);
  const [contracts, setContracts] = useState<ContractRow[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [listStatus, setListStatus] = useState<"loading" | "ready" | "failed">("loading");
  // Naik tiap kontrak berubah, supaya kartu "Kontrak perlu ditindaklanjuti" ikut dimuat ulang.
  const [attentionVersion, setAttentionVersion] = useState(0);
  const [err, setErr] = useState("");
  const [notice, setNotice] = useState(""); // pesan berhasil di halaman

  // Panel "Tambah kontrak" / "Perpanjang": selalu dibuka dengan formulir bersih, supaya sisa isian
  // organisasi lain tidak ikut tersimpan.
  const [panelOpen, setPanelOpen] = useState(false);
  // Terisi = panel dibuka lewat "Perpanjang" untuk organisasi itu; null = "Tambah kontrak" biasa.
  const [renewOrg, setRenewOrg] = useState<AttentionRow["organization"] | null>(null);
  const [creating, setCreating] = useState(false);
  // Galat formulir: per kolom + pesan umum di dekat tombol.
  const [createErrs, setCreateErrs] = useState<Record<string, string>>({});
  const [createErr, setCreateErr] = useState("");

  const [organizationId, setOrganizationId] = useState<number | "">("");
  const [contractNumber, setContractNumber] = useState("");
  const contractNumberRef = useRef<HTMLInputElement>(null);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [status, setStatus] = useState<ContractStatus>("active");
  const [reminderDays, setReminderDays] = useState<number | "">(90); // "" = dikosongkan, beda dengan angka 0
  const [notes, setNotes] = useState("");

  // ubah di tempat
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editContractNumber, setEditContractNumber] = useState("");
  const [editStartDate, setEditStartDate] = useState("");
  const [editEndDate, setEditEndDate] = useState("");
  const [editStatus, setEditStatus] = useState<ContractStatus>("active");
  const [editReminderDays, setEditReminderDays] = useState<number | "">(90);
  const [editNotes, setEditNotes] = useState("");
  const [editErr, setEditErr] = useState("");
  // Selama tidak kosong, tombol di semua baris dikunci: data di layar belum tentu yang terbaru.
  const [busy, setBusy] = useState<"" | "saving" | "deleting" | "reloading">("");

  const orgMap = useMemo(() => {
    const m = new Map<number, string>();
    orgs.forEach((o) => m.set(o.id, o.name));
    return m;
  }, [orgs]);

  useEffect(() => {
    (async () => {
      try {
        const loadOrgs = getOrganizations().then((orgList) => {
          setOrgs(orgList);
          setOrgsReady(true);
        });
        const [contractPage] = await Promise.all([getContracts(), loadOrgs]);
        setContracts(contractPage.data ?? []);
        setTruncated(Boolean(contractPage.truncated));
        setListStatus("ready");
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Gagal memuat data.");
        setListStatus("failed");
      }
    })();
  }, []);

  async function reloadAfterChange() {
    setAttentionVersion((v) => v + 1);
    setBusy("reloading");
    try {
      const contractPage = await getContracts();
      setContracts(contractPage.data ?? []);
      setTruncated(Boolean(contractPage.truncated));
      setListStatus("ready");
    } catch {
      setErr("Tersimpan, tetapi daftar gagal dimuat ulang.");
    } finally {
      setBusy("");
    }
  }

  // Organisasi yang sedang dipilih di panel (judul Perpanjang dan pesan berhasil).
  const panelOrgName = orgMap.get(Number(organizationId)) ?? (renewOrg?.id === organizationId ? renewOrg?.name : null);

  function resetForm() {
    setOrganizationId("");
    setContractNumber("");
    setStartDate("");
    setEndDate("");
    setStatus("active");
    setReminderDays(90);
    setNotes("");
  }

  /** `renew` = baris yang diperpanjang: kontrak baru untuk organisasi itu; kontrak lama tetap sebagai riwayat. */
  function openPanel(renew?: AttentionRow) {
    resetForm();
    setRenewOrg(renew?.organization ?? null);
    if (renew) {
      setOrganizationId(renew.organization.id);
      setStartDate(renewStartDate(renew.end_date));
      setReminderDays(renew.reminder_days);
    }
    setCreateErrs({});
    setCreateErr("");
    setNotice("");
    setPanelOpen(true);
  }

  // Selama menyimpan panel tetap terbuka, supaya pesan galatnya tidak luput.
  function closePanel() {
    if (!creating) setPanelOpen(false);
  }

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    if (creating) return;
    setCreateErr("");

    const local: Record<string, string> = {};
    if (!organizationId) local.organization_id = "Pilih organisasi dulu.";
    if (!contractNumber.trim()) local.contract_number = "Nomor kontrak wajib diisi.";
    if (!startDate) local.start_date = "Tanggal mulai wajib diisi.";
    if (!endDate) local.end_date = "Tanggal akhir wajib diisi.";
    if (reminderDays === "") local.reminder_days_before_end = REMINDER_REQUIRED;
    setCreateErrs(local);
    if (reminderDays === "" || Object.keys(local).length > 0) {
      setCreateErr(CHECK_FIELDS);
      return showCreateError();
    }

    try {
      setCreating(true);
      await createContract({
        organization_id: Number(organizationId),
        contract_number: contractNumber.trim(),
        start_date: startDate,
        end_date: endDate,
        status,
        reminder_days_before_end: reminderDays,
        notes: notes.trim() ? notes.trim() : null,
      });
    } catch (e) {
      const byField = fieldErrors(e);
      setCreateErrs(byField);
      setCreateErr(
        Object.keys(byField).length > 0 ? CHECK_FIELDS : e instanceof Error ? e.message : "Gagal menambahkan kontrak."
      );
      showCreateError();
      return;
    } finally {
      setCreating(false);
    }

    // Sudah tersimpan: tutup panel dulu, supaya gagal memuat daftar tidak mengundang simpan dua kali.
    setPanelOpen(false);
    setErr("");
    setNotice(`${contractNumber.trim()} untuk ${panelOrgName ?? "organisasi ini"} berhasil ditambahkan.`);
    await reloadAfterChange();
  }

  /** Gulir ke kolom bermasalah yang pertama; pesan umumnya selalu terlihat di kaki panel. */
  function showCreateError() {
    requestAnimationFrame(() => {
      const target = document.getElementById("create-contract-form")?.querySelector("[data-field-error]");
      target?.scrollIntoView?.({ behavior: "smooth", block: "center" });
    });
  }

  const orgName = (c: ContractRow) => orgMap.get(c.organization_id) ?? c.organization?.name ?? "Organisasi tidak ditemukan";

  async function onDelete(c: ContractRow) {
    if (
      !window.confirm(
        `Hapus ${c.contract_number} milik ${orgName(c)}? Tindakan ini tidak bisa dibatalkan. Catatan tindak lanjutnya ikut terhapus. Tanpa kontrak aktif lain, customer organisasi ini tidak bisa membuat tiket baru. Pengumuman dan pengingat kontrak untuk organisasi ini juga berhenti muncul bila tidak ada kontrak aktif lain.`
      )
    )
      return;
    setErr("");
    setNotice("");
    setBusy("deleting");
    try {
      await deleteContract(c.id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Gagal menghapus kontrak.");
      setBusy("");
      return;
    }
    setNotice(`${c.contract_number} berhasil dihapus.`);
    // Langsung di layar juga, supaya baris lama tidak tertinggal bila muat ulang gagal.
    setContracts((list) => list.filter((x) => x.id !== c.id));
    await reloadAfterChange();
  }

  function openEdit(c: ContractRow) {
    setEditErr("");
    setEditingId(c.id);
    setEditContractNumber(c.contract_number);
    setEditStartDate(c.start_date ? c.start_date.slice(0, 10) : "");
    setEditEndDate(c.end_date ? c.end_date.slice(0, 10) : "");
    setEditStatus(c.status);
    setEditReminderDays(c.reminder_days_before_end);
    setEditNotes(c.notes ?? "");
  }

  function cancelEdit() {
    setEditingId(null);
    setEditContractNumber("");
    setEditStartDate("");
    setEditEndDate("");
    setEditStatus("active");
    setEditReminderDays(90);
    setEditNotes("");
  }

  async function onUpdate() {
    if (!editingId || busy) return;
    setEditErr("");
    setErr("");
    setNotice("");
    if (editReminderDays === "") return setEditErr(REMINDER_REQUIRED);
    const saved = {
      contract_number: editContractNumber.trim(),
      start_date: editStartDate,
      end_date: editEndDate,
      status: editStatus,
      reminder_days_before_end: editReminderDays,
      notes: editNotes.trim() ? editNotes.trim() : null,
    };
    setBusy("saving");
    try {
      await updateContract(editingId, saved);
    } catch (e) {
      setEditErr(e instanceof Error ? e.message : "Gagal menyimpan kontrak.");
      setBusy("");
      return;
    }
    setNotice(`${saved.contract_number} berhasil diubah.`);
    // Langsung di layar juga, supaya Ubah berikutnya tidak memakai data lama bila muat ulang gagal.
    setContracts((list) => list.map((x) => (x.id === editingId ? { ...x, ...saved } : x)));
    cancelEdit();
    await reloadAfterChange();
  }

  const now = new Date();
  const stat = (n: number) => (listStatus === "ready" ? n : "–");
  const activeCount = contracts.filter((c) => contractDisplayStatus(c, now) === "active").length;

  return (
    <>
      <div className="space-y-6">
        <PageHead
          title="Kontrak"
          subtitle="Masa berlaku layanan tiap organisasi."
          action={
            <button type="button" className={adminPrimaryBtn} onClick={() => openPanel()}>
              Tambah kontrak
            </button>
          }
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard icon={<FileText className="size-5" />} tone="teal" value={stat(contracts.length)} label="Total kontrak" />
          <StatCard icon={<CircleCheck className="size-5" />} tone="emerald" value={stat(activeCount)} label="Aktif" />
          <StatCard
            icon={<Clock className="size-5" />}
            tone="sky"
            value={stat(contracts.length - activeCount)}
            label="Belum mulai, habis, atau dihentikan"
          />
        </div>

        {notice ? (
          <div role="status" className="rounded-[10px] bg-[var(--k-petrol-2)] px-4 py-3 text-sm font-semibold text-[var(--k-petrol)]">
            {notice}
          </div>
        ) : null}
        {err ? (
          <div role="alert" className="rounded-[10px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {err}
          </div>
        ) : null}

        {/* Pengingat kontrak (fitur 20 fase 2) */}
        <SectionCard icon={<Clock className="size-4" />} title="Kontrak perlu ditindaklanjuti">
          <ContractAttentionList key={attentionVersion} onRenew={openPanel} renewDisabled={!orgsReady} />
        </SectionCard>

        {/* Daftar */}
        <div className={LIST_SURFACE}>
          {contracts.length === 0 ? (
            <p className="border-b border-[var(--k-line)] py-8 text-center text-sm text-[var(--k-muted)]">
              {listStatus === "failed"
                ? "Daftar kontrak belum bisa ditampilkan."
                : listStatus === "loading"
                ? "Memuat…"
                : "Belum ada kontrak. Tambah kontrak pertama."}
            </p>
          ) : (
            <ul aria-label="Daftar kontrak">
              {contracts.map((c) => (
                <li key={c.id} className="border-b border-[var(--k-line)] py-4">
                  {editingId === c.id ? (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Field label="Nomor kontrak" htmlFor="contract-edit-number">
                          <input
                            id="contract-edit-number"
                            className={adminInput}
                            value={editContractNumber}
                            onChange={(e) => setEditContractNumber(e.target.value)}
                            autoFocus
                          />
                        </Field>
                        <Field label="Status" htmlFor="contract-edit-status">
                          <select
                            id="contract-edit-status"
                            className={adminInput}
                            value={editStatus}
                            onChange={(e) => setEditStatus(e.target.value as ContractStatus)}
                          >
                            {statusOptions}
                          </select>
                        </Field>
                        <Field label="Tanggal mulai" htmlFor="contract-edit-start">
                          <input
                            id="contract-edit-start"
                            type="date"
                            className={adminInput}
                            value={editStartDate}
                            onChange={(e) => setEditStartDate(e.target.value)}
                          />
                        </Field>
                        <Field label="Tanggal akhir" htmlFor="contract-edit-end">
                          <input
                            id="contract-edit-end"
                            type="date"
                            className={adminInput}
                            value={editEndDate}
                            onChange={(e) => setEditEndDate(e.target.value)}
                          />
                        </Field>
                        <Field label="Hari pengingat" htmlFor="contract-edit-reminder">
                          <input
                            id="contract-edit-reminder"
                            type="number"
                            className={adminInput}
                            value={editReminderDays}
                            onChange={(e) => setEditReminderDays(e.target.value === "" ? "" : Number(e.target.value))}
                            min={0}
                            max={3650}
                          />
                        </Field>
                        <Field label="Catatan" htmlFor="contract-edit-notes">
                          <input
                            id="contract-edit-notes"
                            className={adminInput}
                            value={editNotes}
                            onChange={(e) => setEditNotes(e.target.value)}
                          />
                        </Field>
                      </div>
                      {editErr ? (
                        <p role="alert" className="rounded-[10px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                          {editErr}
                        </p>
                      ) : null}
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className={adminPrimaryBtn} onClick={onUpdate} disabled={busy !== ""}>
                          {busy === "saving" ? "Menyimpan…" : "Simpan"}
                        </button>
                        <button type="button" className={adminGhostBtn} onClick={cancelEdit} disabled={busy === "saving"}>
                          Batal
                        </button>
                        <DeleteButton name={c.contract_number} onClick={() => onDelete(c)} disabled={busy !== ""} />
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
                      <div className="min-w-0 sm:flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="min-w-0 break-words text-[15px] font-bold text-[var(--k-ink)]">{c.contract_number}</span>
                          <StatusBadge status={contractDisplayStatus(c, now)} />
                        </div>
                        <p className="mt-1 break-words text-sm text-[var(--k-muted)]">
                          {`${orgName(c)} · ${fmtDateHuman(c.start_date)} – ${fmtDateHuman(c.end_date)}`}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className={adminGhostBtn}
                          aria-label={`Ubah ${c.contract_number}`}
                          onClick={() => openEdit(c)}
                          disabled={busy !== ""}
                        >
                          Ubah
                        </button>
                        <DeleteButton name={c.contract_number} onClick={() => onDelete(c)} disabled={busy !== ""} />
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          {truncated ? <TruncatedNote shown={contracts.length} /> : null}
        </div>
      </div>

      <SlideOver
        open={panelOpen}
        title={renewOrg ? ["Perpanjang kontrak", panelOrgName].filter(Boolean).join(" ") : "Tambah kontrak"}
        onClose={closePanel}
        initialFocusRef={renewOrg ? contractNumberRef : undefined}
        footer={
          <>
            {createErr ? (
              <p role="alert" className="w-full rounded-[10px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {createErr}
              </p>
            ) : null}
            <button type="button" className={adminGhostBtn} onClick={closePanel} disabled={creating}>
              Batal
            </button>
            <button type="submit" form="create-contract-form" className={adminPrimaryBtn} disabled={creating}>
              {creating ? "Menyimpan…" : "Simpan"}
            </button>
          </>
        }
      >
        <form id="create-contract-form" className="space-y-4" onSubmit={onCreate}>
          <Field label="Organisasi" htmlFor="contract-org" error={createErrs.organization_id}>
            <select
              id="contract-org"
              className={adminInput}
              value={organizationId}
              onChange={(e) => setOrganizationId(e.target.value ? Number(e.target.value) : "")}
            >
              <option value="">Pilih organisasi</option>
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Nomor kontrak" htmlFor="contract-number" error={createErrs.contract_number}>
            <input
              id="contract-number"
              ref={contractNumberRef}
              className={adminInput}
              value={contractNumber}
              onChange={(e) => setContractNumber(e.target.value)}
              placeholder="mis. KTR-2026-001"
            />
          </Field>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Tanggal mulai" htmlFor="contract-start" error={createErrs.start_date}>
              <input
                id="contract-start"
                type="date"
                className={adminInput}
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </Field>
            <Field label="Tanggal akhir" htmlFor="contract-end" error={createErrs.end_date}>
              <input
                id="contract-end"
                type="date"
                className={adminInput}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Status" htmlFor="contract-status" error={createErrs.status}>
              <select
                id="contract-status"
                className={adminInput}
                value={status}
                onChange={(e) => setStatus(e.target.value as ContractStatus)}
              >
                {statusOptions}
              </select>
            </Field>
            <Field label="Hari pengingat" htmlFor="contract-reminder" error={createErrs.reminder_days_before_end}>
              <input
                id="contract-reminder"
                type="number"
                className={adminInput}
                value={reminderDays}
                onChange={(e) => setReminderDays(e.target.value === "" ? "" : Number(e.target.value))}
                min={0}
                max={3650}
              />
            </Field>
          </div>

          <Field label="Catatan (opsional)" htmlFor="contract-notes" error={createErrs.notes}>
            <textarea
              id="contract-notes"
              className={cn(adminInput, "h-auto py-2")}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              placeholder="Catatan kontrak"
            />
          </Field>
        </form>
      </SlideOver>
    </>
  );
}

function StatusBadge({ status }: { status: ContractDisplayStatus }) {
  return (
    <span className={cn("inline-block rounded-full px-3 py-1 text-[13px] font-bold", BADGE[status]?.cls)}>
      {BADGE[status]?.label ?? status}
    </span>
  );
}

function DeleteButton({ name, onClick, disabled }: { name: string; onClick: () => void; disabled: boolean }) {
  return (
    <button
      type="button"
      className={cn(adminGhostBtn, "border-[var(--k-line)] text-[var(--k-signal)] hover:bg-red-50")}
      aria-label={`Hapus ${name}`}
      onClick={onClick}
      disabled={disabled}
    >
      Hapus
    </button>
  );
}
