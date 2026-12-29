"use client";

import { LIST_SURFACE } from "@/lib/surface";
import { useEffect, useState } from "react";
import { Wrench, CircleCheck, CircleSlash } from "lucide-react";
import { createEngineer, deleteEngineer, getEngineerCandidates, getEngineers } from "@/lib/engineers";
import { PageHead, StatCard, Field, adminInput, adminPrimaryBtn, adminGhostBtn } from "@/components/admin/ui";
import { SlideOver } from "@/components/admin/SlideOver";
import { cn } from "@/lib/utils";

type CandidateUser = {
  id: number;
  name: string;
  email: string;
};

type EngineerRow = {
  id: number;
  user_id: number;
  title?: string | null;
  level: string;
  phone?: string | null;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
  user?: {
    id: number;
    name: string;
    email: string;
  };
};

const LEVELS = ["junior", "mid", "senior", "lead"] as const;

/** Nilai yang dikirim ke API tetap junior/mid/senior/lead; hanya labelnya yang Indonesia. */
const LEVEL_LABEL: Record<string, string> = { junior: "Junior", mid: "Menengah", senior: "Senior", lead: "Lead" };

const badgeCls = "inline-block rounded-full px-3 py-1 text-[13px] font-bold";
const activeCls = (on: boolean) => (on ? "bg-[var(--k-petrol-2)] text-[var(--k-petrol)]" : "bg-slate-100 text-slate-700");

const engineerName = (eng: EngineerRow) => eng.user?.name ?? "Pengguna tidak dikenal";

export default function EngineersPage() {
  const [loading, setLoading] = useState(true); // daftar engineer + calon
  const [listStatus, setListStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(""); // pesan berhasil di halaman

  const [engineers, setEngineers] = useState<EngineerRow[]>([]);
  const [candidates, setCandidates] = useState<CandidateUser[]>([]);

  // panel "Tambah engineer": isian disimpan di sini, jadi tetap ada walau panel ditutup
  const [panelOpen, setPanelOpen] = useState(false);
  const [formError, setFormError] = useState("");
  const [creating, setCreating] = useState(false);
  const [userId, setUserId] = useState<number | "">("");
  const [title, setTitle] = useState("");
  const [level, setLevel] = useState<(typeof LEVELS)[number]>("mid");
  const [phone, setPhone] = useState("");
  const [isActive, setIsActive] = useState(true);

  async function loadAll() {
    setLoading(true);
    try {
      // Server bisa membalas {data:[...]}, {data:{data:[...]}}, atau array langsung.
      const engJson = await getEngineers();
      const rows = [engJson?.data, engJson?.data?.data, engJson].find(Array.isArray) ?? [];
      setEngineers(rows as EngineerRow[]);
      setListStatus("ready");

      const cand = await getEngineerCandidates();
      setCandidates(Array.isArray(cand) ? cand : cand?.data ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat data.");
      setListStatus((s) => (s === "loading" ? "failed" : s));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  function openPanel() {
    setFormError("");
    setNotice("");
    setPanelOpen(true);
  }

  // Selama menyimpan panel tetap terbuka, supaya pesan galatnya tidak luput.
  function closePanel() {
    if (!creating) setPanelOpen(false);
  }

  async function onCreate() {
    setFormError("");
    if (userId === "") return setFormError("Pilih pengguna dulu.");

    try {
      setCreating(true);
      await createEngineer({
        user_id: userId,
        title: title.trim() || null,
        level,
        phone: phone.trim() || null,
        is_active: isActive,
      });
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Gagal menambahkan engineer.");
      return;
    } finally {
      setCreating(false);
    }

    // Sudah tersimpan: tutup panel dulu, supaya gagal memuat daftar tidak mengundang simpan dua kali.
    setPanelOpen(false);
    setError("");
    setNotice(`${candidates.find((c) => c.id === userId)?.name ?? "Engineer"} berhasil ditambahkan.`);
    setUserId("");
    setTitle("");
    setLevel("mid");
    setPhone("");
    setIsActive(true);
    await loadAll();
  }

  async function onDelete(eng: EngineerRow) {
    if (
      !window.confirm(
        `Hapus ${engineerName(eng)}? Tindakan ini tidak bisa dibatalkan. Yang dihapus hanya data engineer; akun, grup tim, dan tiketnya tidak berubah.`
      )
    )
      return;
    setError("");
    setNotice("");
    try {
      setDeleting(true);
      await deleteEngineer(eng.id);
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menghapus engineer.");
    } finally {
      setDeleting(false);
    }
  }

  const count = (n: number) => (listStatus === "ready" ? n : "–");

  return (
    <>
      <div className="space-y-6">
        <PageHead
          title="Engineer"
          subtitle="Profil engineer: jabatan, tingkat, dan telepon. Siapa yang menangani tiket diatur di Anggota tim."
          action={
            <button type="button" className={adminPrimaryBtn} onClick={openPanel}>
              Tambah engineer
            </button>
          }
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard icon={<Wrench className="size-5" />} tone="teal" value={count(engineers.length)} label="Total engineer" />
          <StatCard
            icon={<CircleCheck className="size-5" />}
            tone="emerald"
            value={count(engineers.filter((e) => e.is_active).length)}
            label="Aktif"
          />
          <StatCard
            icon={<CircleSlash className="size-5" />}
            tone="slate"
            value={count(engineers.filter((e) => !e.is_active).length)}
            label="Nonaktif"
          />
        </div>

        {notice ? (
          <div role="status" className="rounded-[10px] bg-[var(--k-petrol-2)] px-4 py-3 text-sm font-semibold text-[var(--k-petrol)]">
            {notice}
          </div>
        ) : null}
        {error ? (
          <div role="alert" className="rounded-[10px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        ) : null}

        {/* Daftar */}
        <div className={LIST_SURFACE}>
          {engineers.length === 0 ? (
            <p className="border-b border-[var(--k-line)] py-8 text-center text-sm text-[var(--k-muted)]">
              {listStatus === "failed"
                ? "Daftar engineer belum bisa ditampilkan."
                : listStatus === "loading"
                ? "Memuat…"
                : "Belum ada engineer. Tambah engineer pertama."}
            </p>
          ) : (
            <ul>
              {engineers.map((eng) => (
                <li key={eng.id} className="border-b border-[var(--k-line)] py-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
                    <div className="min-w-0 sm:flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="min-w-0 break-words text-[15px] font-bold text-[var(--k-ink)]">{engineerName(eng)}</span>
                        <span className={cn(badgeCls, "border border-[var(--k-line)] bg-white text-[var(--k-ink)]")}>
                          {LEVEL_LABEL[eng.level] ?? eng.level}
                        </span>
                        <span className={cn(badgeCls, activeCls(eng.is_active))}>{eng.is_active ? "Aktif" : "Nonaktif"}</span>
                      </div>
                      <p className="mt-1 break-words text-sm text-[var(--k-muted)]">
                        {[eng.user?.email, eng.title, eng.phone].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 sm:gap-4">
                      <button
                        type="button"
                        className={cn(adminGhostBtn, "border-[var(--k-line)] text-[var(--k-signal)] hover:bg-red-50")}
                        aria-label={`Hapus ${engineerName(eng)}`}
                        onClick={() => onDelete(eng)}
                        disabled={deleting}
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <SlideOver
        open={panelOpen}
        title="Tambah engineer"
        onClose={closePanel}
        footer={
          <>
            {formError ? (
              <p role="alert" className="w-full rounded-[10px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {formError}
              </p>
            ) : null}
            <button type="button" className={adminGhostBtn} onClick={closePanel} disabled={creating}>
              Batal
            </button>
            <button type="button" className={adminPrimaryBtn} onClick={onCreate} disabled={creating || loading}>
              {creating ? "Menyimpan…" : "Simpan"}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Pengguna" htmlFor="engineer-user">
            <select
              id="engineer-user"
              className={adminInput}
              value={userId}
              onChange={(e) => setUserId(e.target.value ? Number(e.target.value) : "")}
              disabled={creating || loading}
            >
              <option value="">Pilih pengguna</option>
              {candidates.map((u) => (
                <option key={u.id} value={u.id}>
                  {`${u.name} (${u.email})`}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Jabatan (opsional)" htmlFor="engineer-title">
            <input
              id="engineer-title"
              className={adminInput}
              placeholder="mis. DBA"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={creating}
            />
          </Field>
          <Field label="Tingkat" htmlFor="engineer-level">
            <select
              id="engineer-level"
              className={adminInput}
              value={level}
              onChange={(e) => setLevel(e.target.value as (typeof LEVELS)[number])}
              disabled={creating}
            >
              {LEVELS.map((l) => (
                <option key={l} value={l}>
                  {LEVEL_LABEL[l]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Telepon (opsional)" htmlFor="engineer-phone">
            <input
              id="engineer-phone"
              className={adminInput}
              placeholder="08xxxxxxxxxx"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              disabled={creating}
            />
          </Field>
          <label className="flex min-h-11 items-center gap-2 text-sm text-[var(--k-ink)]">
            <input
              type="checkbox"
              className="size-4 accent-[var(--k-petrol)]"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              disabled={creating}
            />
            Aktif
          </label>
        </div>
      </SlideOver>
    </>
  );
}
