// SLA dua arah (fitur 18 fase 2).
import { apiFetch } from "@/lib/api";
import { takeOrFetch, ticketPaths } from "@/lib/ticket-preload";

export type SlaUnit = "jam" | "hari";
export type SlaSettingsInput = {
  viriya_value: number;
  viriya_unit: SlaUnit;
  customer_value: number;
  customer_unit: SlaUnit;
  business_hours: boolean;
  /** Hari kerja, 0 = Minggu … 6 = Sabtu. */
  work_days: number[];
  work_start: string;
  work_end: string;
  /** Tanggal libur "YYYY-MM-DD". */
  holidays: string[];
  /** Revisi B3: pengingat "Masih kami kerjakan" setelah N hari kerja (1–10). */
  hold_reminder_days?: number;
};
export type SlaSettings = SlaSettingsInput & {
  work_hours_label: string;
  updated_at: string | null;
  can_edit: boolean;
  /** Revisi B12: siapa terakhir mengubah + 5 perubahan terakhir. */
  updated_by_name?: string | null;
  history?: { at: string | null; by: string | null; changes: string[] }[];
};

export type SlaSideSummary = {
  turns: number;
  on_time: number;
  pct: number | null;
  avg_minutes: number | null;
  /** Berapa giliran yang dinilai dari jam pengerjaan. */
  manual?: number;
};
export type SlaOrgRow = { organization_id: number; organization: string; viriya: SlaSideSummary; customer: SlaSideSummary };

export type SlaSide = "viriya" | "customer" | "work";
export type SlaOverdueRow = {
  ticket_id: number;
  ticket_number: string | null;
  subject: string;
  organization_id: number;
  organization: string | null;
  side: SlaSide;
  since: string;
  minutes: number;
  target_minutes: number | null;
};
export type SlaTurn = {
  side: SlaSide;
  start: string;
  end: string | null;
  running: boolean;
  minutes: number;
  target_minutes: number | null;
  status: "on_time" | "late" | "pending" | "not_scored";
  /** Jam pengerjaan yang diisi staf (tiket tertutup), bukan giliran sungguhan. */
  manual?: boolean;
  /** Giliran asli yang tidak dinilai karena digantikan jam pengerjaan. */
  replaced?: boolean;
};
export type TicketSla = {
  turns: SlaTurn[];
  targets: { viriya: string; customer: string };
  target_minutes?: { viriya: number; customer: number };
};

export async function getSlaSettings(): Promise<SlaSettings> {
  const res = await apiFetch<{ data: SlaSettings }>("/portal/sla/settings");
  return res.data;
}

export async function saveSlaSettings(input: SlaSettingsInput): Promise<SlaSettings> {
  const res = await apiFetch<{ data: SlaSettings }>("/portal/sla/settings", { method: "PUT", body: JSON.stringify(input) });
  return res.data;
}

export async function getSlaAssessment(days: number | "all" = 30): Promise<SlaOrgRow[]> {
  const res = await apiFetch<{ data?: SlaOrgRow[] }>(`/portal/sla/assessment?days=${days}`);
  return res?.data ?? [];
}

export async function getSlaOverdue(): Promise<SlaOverdueRow[]> {
  const res = await apiFetch<{ data?: SlaOverdueRow[] }>("/portal/sla/overdue");
  return res?.data ?? [];
}

export async function getTicketSla(ticketId: number | string): Promise<TicketSla> {
  const res = await takeOrFetch<{ data: TicketSla }>(ticketPaths.sla(ticketId));
  return res.data;
}

/** "45 menit", "2 jam", "5 jam 22 menit". Lama dalam jam (kerja) apa adanya. */
export function durationLabel(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return "–";
  if (minutes < 60) return `${minutes} menit`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} jam ${m} menit` : `${h} jam`;
}

export function sideLabel(side: SlaSide): string {
  if (side === "viriya") return "Menunggu Viriya";
  if (side === "customer") return "Menunggu customer";
  return "Dikerjakan Viriya";
}

/** Gabungan beberapa organisasi untuk kartu ringkasan: rata-rata ditimbang jumlah giliran. */
export function slaTotals(rows: SlaOrgRow[], side: "viriya" | "customer"): SlaSideSummary {
  let turns = 0;
  let onTime = 0;
  let minutes = 0;
  for (const r of rows) {
    const s = r[side];
    turns += s.turns;
    onTime += s.on_time;
    minutes += (s.avg_minutes ?? 0) * s.turns;
  }
  return turns === 0
    ? { turns: 0, on_time: 0, pct: null, avg_minutes: null }
    : { turns, on_time: onTime, pct: Math.round((onTime / turns) * 100), avg_minutes: Math.round(minutes / turns) };
}
