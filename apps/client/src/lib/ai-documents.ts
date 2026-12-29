// Dokumen sumber AI (G4 fitur 27): hanya untuk AI, customer tidak pernah mengunduh.
import { apiFetch, apiUpload } from "@/lib/api";

export type AiDocAudience = "staff" | "customer";
export type AiDocStatus = "processing" | "ready" | "failed";

export type AiDocRow = {
  id: number;
  name: string;
  product: { id: number; name: string } | null;
  organization: { id: number; name: string } | null;
  audience: AiDocAudience;
  version: number;
  active_version: number;
  status: AiDocStatus;
  pages: number | null;
  error: string | null;
  size: number;
  uploaded_by: string | null;
  updated_at: string | null;
  can_manage: boolean;
};

export type AiDocEvent = { action: string; version: number | null; by: string | null; at: string | null };
export type AiDocOption = { id: number; name: string };

export const AUDIENCE_LABEL: Record<AiDocAudience, string> = {
  staff: "Hanya untuk staf",
  customer: "Boleh dipakai untuk jawaban customer",
};

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
export const ACCEPT = ".pdf,.docx,.pptx,.xlsx,.png,.jpg,.jpeg";

export function statusLabel(row: Pick<AiDocRow, "status" | "pages">): string {
  if (row.status === "ready") return `Siap (${row.pages ?? 0} hlm)`;
  if (row.status === "failed") return "Gagal dibaca";
  return "Diproses";
}

export const listAiDocuments = () => apiFetch<{ data: AiDocRow[]; can_manage: boolean }>("/ai-documents");

export const getAiDocument = (id: number) => apiFetch<AiDocRow & { events: AiDocEvent[] }>(`/ai-documents/${id}`);

export const getAiDocumentOptions = () =>
  apiFetch<{ products: AiDocOption[]; organizations: AiDocOption[] }>("/ai-documents/options");

export const uploadAiDocument = (fd: FormData) => apiUpload<AiDocRow>("/ai-documents", fd);

export const replaceAiDocument = (id: number, fd: FormData) => apiUpload<AiDocRow>(`/ai-documents/${id}/versions`, fd);

export const retryAiDocument = (id: number) => apiFetch<AiDocRow>(`/ai-documents/${id}/retry`, { method: "POST" });

export const deleteAiDocument = (id: number) => apiFetch<void>(`/ai-documents/${id}`, { method: "DELETE" });
