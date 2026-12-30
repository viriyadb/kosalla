import { apiFetch } from "@/lib/api";

/**
 * Data detail tiket yang dulu baru diminta setelah tiketnya selesai dimuat. Halaman memintanya di awal,
 * lalu tiap kartu mengambil hasilnya sekali lewat `takeOrFetch`. Pengambilan berikutnya selalu baru.
 */
const MAX_AGE_MS = 10_000;
const started = new Map<string, { at: number; response: Promise<unknown> }>();

function start(path: string) {
  const response = apiFetch<unknown>(path);
  response.catch(() => {}); // ditangani kartu yang memakainya
  started.set(path, { at: Date.now(), response });
}

export function takeOrFetch<T>(path: string): Promise<T> {
  const hit = started.get(path);
  started.delete(path);
  return hit && Date.now() - hit.at <= MAX_AGE_MS ? (hit.response as Promise<T>) : apiFetch<T>(path);
}

export const ticketPaths = {
  history: (id: number | string) => `/portal/tickets/${id}/history`,
  sla: (id: number | string) => `/portal/tickets/${id}/sla`,
  ai: (id: number | string) => `/tickets/${id}/ai`,
  conversation: (id: number | string) => `/tickets/${id}/assistant-conversation`,
};

/** `staff`: SLA, AI, dan percakapan Asisten hanya boleh diminta staf; server menolak customer. */
export function preloadTicket(ticketId: number | string, staff: boolean) {
  start(ticketPaths.history(ticketId));
  if (!staff) return;
  start(ticketPaths.sla(ticketId));
  start(ticketPaths.ai(ticketId));
  start(ticketPaths.conversation(ticketId));
}
