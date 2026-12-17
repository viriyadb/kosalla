"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, Building2, History, Sparkles, ToggleRight } from "lucide-react";
import { PageHead, SectionCard, adminGhostBtn } from "@/components/admin/ui";
import { cn } from "@/lib/utils";
import {
  AI_FEATURES,
  getAiSettings,
  getAiStatus,
  saveAiSettings,
  setOrgAi,
  type AiSettings,
  type AiSettingsPayload,
  type AiStatus,
} from "@/lib/ai-settings";

const fmt = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" })
    : "";

function Switch({ on, label, onChange, disabled }: { on: boolean; label: string; onChange: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={cn(
        "relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:opacity-60",
        on ? "bg-teal-600" : "bg-slate-300"
      )}
    >
      <span className={cn("absolute top-0.5 size-4 rounded-full bg-white transition-all", on ? "left-[18px]" : "left-0.5")} />
    </button>
  );
}

/** Admin → Pengaturan AI (G4 fitur 22). Saklar langsung tersimpan; gagal → kembali + pesan. */
export default function AiSettingsPanel() {
  const [data, setData] = useState<AiSettingsPayload | null>(null);
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const checkStatus = useCallback(() => {
    getAiStatus().then(setStatus).catch(() => setStatus({ ok: false, checked_at: new Date().toISOString() }));
  }, []);

  useEffect(() => {
    getAiSettings().then(setData).catch((e: Error) => setError(e.message));
    checkStatus();
  }, [checkStatus]);

  async function toggleSetting(key: keyof AiSettings) {
    if (!data) return;
    const before = data;
    const next = { ...data.settings, [key]: !data.settings[key] };
    setData({ ...data, settings: next });
    setError(null);
    setBusy(true);
    try {
      setData(await saveAiSettings(next));
    } catch (e) {
      setData(before);
      setError((e as Error).message || "Gagal menyimpan pengaturan AI.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleOrg(id: number, on: boolean) {
    if (!data) return;
    const before = data;
    setData({ ...data, organizations: data.organizations.map((o) => (o.id === id ? { ...o, ai_enabled: on } : o)) });
    setError(null);
    setBusy(true);
    try {
      setData(await setOrgAi(id, on));
    } catch (e) {
      setData(before);
      setError((e as Error).message || "Gagal mengubah AI organisasi.");
    } finally {
      setBusy(false);
    }
  }

  const s = data?.settings;

  return (
    <div className="space-y-6">
      <PageHead
        icon={<Sparkles className="size-5" />}
        title="Pengaturan AI"
        subtitle="Nyala/mati AI untuk semua, per fitur, dan per organisasi. Kalau AI mati, Kosalla tetap berjalan seperti biasa."
      />

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <SectionCard
        icon={<Activity className="size-4" />}
        title="Server AI"
        action={
          <button type="button" className={adminGhostBtn} onClick={checkStatus}>
            Cek ulang
          </button>
        }
      >
        {status === null ? (
          <p className="text-sm text-slate-500">Memeriksa server AI…</p>
        ) : (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span
              className={cn(
                "inline-flex items-center gap-2 rounded-full px-3 py-1 font-semibold",
                status.ok ? "bg-teal-50 text-teal-700" : "bg-rose-50 text-rose-700"
              )}
            >
              <span className="size-2 rounded-full bg-current" />
              {status.ok ? "Server AI terhubung" : "Server AI tidak terhubung"}
            </span>
            <span className="text-slate-500">Dicek {fmt(status.checked_at)}</span>
          </div>
        )}
      </SectionCard>

      {data && s && (
        <>
          <SectionCard icon={<ToggleRight className="size-4" />} title="Fitur">
            <div className="divide-y divide-slate-100">
              <div className="flex items-center justify-between gap-4 pb-3">
                <div>
                  <p className="font-semibold text-slate-900">AI di Kosalla</p>
                  <p className="text-sm text-slate-500">Tombol utama. Mati = semua fitur AI berhenti untuk semua organisasi.</p>
                </div>
                <Switch on={s.enabled} label="AI di Kosalla" disabled={busy} onChange={() => toggleSetting("enabled")} />
              </div>
              {AI_FEATURES.map((f) => (
                <div key={f.key} className="flex items-center justify-between gap-4 py-3">
                  <div>
                    <p className="font-medium text-slate-900">{f.label}</p>
                    <p className="text-sm text-slate-500">{f.hint}</p>
                  </div>
                  <Switch on={s[f.key]} label={f.label} disabled={busy} onChange={() => toggleSetting(f.key)} />
                </div>
              ))}
            </div>
          </SectionCard>

          <SectionCard
            icon={<Building2 className="size-4" />}
            title="Per organisasi"
            subtitle="Organisasi baru otomatis mati."
          >
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wider text-slate-500">
                    <th className="py-2 pr-4">Organisasi</th>
                    <th className="py-2 pr-4">AI</th>
                    <th className="py-2">Terakhir diubah</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.organizations.map((o) => (
                    <tr key={o.id}>
                      <td className="py-2.5 pr-4 font-medium text-slate-900">{o.name}</td>
                      <td className="py-2.5 pr-4">
                        <Switch
                          on={o.ai_enabled}
                          label={`AI ${o.name}`}
                          disabled={busy}
                          onChange={() => toggleOrg(o.id, !o.ai_enabled)}
                        />
                      </td>
                      <td className="py-2.5 text-slate-500">
                        {o.changed_by || o.changed_at ? `${o.changed_by ?? "—"} · ${fmt(o.changed_at)}` : "Belum pernah diubah"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>

          <SectionCard
            icon={<Activity className="size-4" />}
            title="Pemakaian 7 hari terakhir"
            subtitle="Jumlah permintaan, tanpa isi pertanyaan."
          >
            {data.usage.length === 0 ? (
              <p className="text-sm text-slate-500">Belum ada pemakaian AI dalam 7 hari terakhir.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm tabular-nums">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wider text-slate-500">
                      <th className="py-2 pr-4">Organisasi</th>
                      <th className="py-2 pr-4 text-right">Asisten</th>
                      <th className="py-2 pr-4 text-right">Draf</th>
                      <th className="py-2 pr-4 text-right">Ringkasan</th>
                      <th className="py-2 pr-4 text-right">Dokumen</th>
                      <th className="py-2 text-right">Belum terjawab</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.usage.map((u) => (
                      <tr key={u.organization_id}>
                        <td className="py-2.5 pr-4 text-slate-900">{u.organization ?? `#${u.organization_id}`}</td>
                        <td className="py-2.5 pr-4 text-right">{u.assistant}</td>
                        <td className="py-2.5 pr-4 text-right">{u.draft}</td>
                        <td className="py-2.5 pr-4 text-right">{u.summary}</td>
                        <td className="py-2.5 pr-4 text-right">{u.document}</td>
                        <td className="py-2.5 text-right">{u.unanswered}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>

          <SectionCard icon={<History className="size-4" />} title="Riwayat perubahan">
            {data.history.length === 0 ? (
              <p className="text-sm text-slate-500">Belum ada perubahan.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {data.history.map((h, i) => (
                  <li key={i} className="flex flex-wrap gap-x-2">
                    <span className="text-slate-500">
                      {fmt(h.at)} · {h.by ?? "—"}
                    </span>
                    <span className="text-slate-900">{h.text}</span>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </>
      )}
    </div>
  );
}
