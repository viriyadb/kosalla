// Jam pengerjaan tiket: diisi staf selama tiket terbuka, dipakai menilai SLA setelah tiket ditutup.
import { apiFetch } from "@/lib/api";

export type TicketWork = {
  minutes: number;
  /** Tanggal dikerjakan "YYYY-MM-DD", hanya keterangan. */
  date: string | null;
  note: string | null;
  by_name: string | null;
  at: string | null;
};

export type WorkHoursInput = { minutes: number; work_date?: string | null; note?: string | null };

/** Pilihan cepat di dialog. */
export const QUICK_MINUTES = [30, 60, 120, 180, 240];
/** 999 jam 59 menit, sama dengan batas di API. */
export const MAX_MINUTES = 59_999;

export async function saveWorkHours(ticketId: number | string, input: WorkHoursInput): Promise<TicketWork> {
  const res = await apiFetch<{ data: { work: TicketWork } }>(`/tickets/${ticketId}/work-hours`, {
    method: "PUT",
    body: JSON.stringify(input),
  });
  return res.data.work;
}

export async function clearWorkHours(ticketId: number | string): Promise<void> {
  await apiFetch(`/tickets/${ticketId}/work-hours`, { method: "DELETE" });
}
