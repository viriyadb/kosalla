// Admin → Pengaturan AI (G4 fitur 22): tombol utama, per fitur, per organisasi.
import { apiFetch } from "@/lib/api";

export type AiSettings = {
  enabled: boolean;
  assistant_enabled: boolean;
  draft_enabled: boolean;
  topics_enabled: boolean;
  summary_enabled: boolean;
};

export type AiOrgRow = {
  id: number;
  name: string;
  ai_enabled: boolean;
  changed_by: string | null;
  changed_at: string | null;
};

export type AiUsageRow = {
  organization_id: number;
  organization: string | null;
  assistant: number;
  draft: number;
  summary: number;
  topics: number;
  document: number;
  unanswered: number;
};

export type AiSettingsPayload = {
  settings: AiSettings;
  organizations: AiOrgRow[];
  usage: AiUsageRow[];
  history: { at: string | null; by: string | null; text: string }[];
};

export type AiStatus = { ok: boolean; checked_at: string };

/** Saklar fitur, urutan tampil. */
export const AI_FEATURES: { key: keyof AiSettings; label: string; hint: string }[] = [
  { key: "assistant_enabled", label: "Asisten di portal customer", hint: "Floating chat + kotak di halaman Buat tiket" },
  { key: "draft_enabled", label: "Draf balasan", hint: "Dibuat saat staf klik \"Buat draf AI\"" },
  { key: "topics_enabled", label: "Topik masalah terbanyak", hint: "Rekap harian 06.00" },
  { key: "summary_enabled", label: "Ringkasan tiket", hint: "Dibuat saat staf klik \"Ringkas\"" },
];

export const getAiSettings = () => apiFetch<AiSettingsPayload>("/admin/ai-settings");

export const saveAiSettings = (s: AiSettings) =>
  apiFetch<AiSettingsPayload>("/admin/ai-settings", { method: "PUT", body: JSON.stringify(s) });

export const setOrgAi = (id: number, on: boolean) =>
  apiFetch<AiSettingsPayload>(`/admin/ai-settings/organizations/${id}`, {
    method: "PUT",
    body: JSON.stringify({ ai_enabled: on }),
  });

export const getAiStatus = () => apiFetch<AiStatus>("/admin/ai-settings/status");
