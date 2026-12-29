// Paket penugasan (fase 2): data Proyek dan Distribusi Tiket oleh PM (fitur 12).
import { apiFetch } from "@/lib/api";

export type PortalProject = { id: number; name: string; pm_name: string | null };

export type Ref = { id: number; name: string };

export type AdminProject = {
  id: number;
  name: string;
  is_active: boolean;
  organization: Ref | null;
  pm: Ref | null;
  team_groups: Ref[];
  /** Revisi B5: tiket proyek yang masih menunggu distribusi PM. */
  waiting_count?: number;
};

export type ProjectInput = {
  organization_id: number;
  name: string;
  pm_user_id: number | null;
  team_group_ids: number[];
  is_active: boolean;
};

export type DistributionTicket = {
  id: number;
  ticket_number: string | null;
  subject: string;
  priority: string;
  created_at: string | null;
  organization: string | null;
  project: string;
  team_groups: Ref[];
  // Divisi produk tiket: pilihan "Sesuai produk" untuk masalah di luar proyek.
  product_name?: string | null;
  product_team?: Ref | null;
};

export type DistributionDone = {
  ticket_id: number;
  ticket_number: string | null;
  subject?: string | null;
  priority?: string | null;
  organization?: string | null;
  project?: string | null;
  team: string | null;
  pic: string | null;
  distributed_at?: string | null;
};

export type Distribution = {
  waiting: DistributionTicket[];
  done_today: DistributionDone[];
  /** Riwayat menurut rentang yang diminta (bawaan hari ini). */
  done?: DistributionDone[];
  project_count?: number;
};

/** Isi tiket untuk dilihat PM sebelum memilih divisi. */
export type TicketPreview = {
  id: number;
  description_html: string | null;
  category?: string | null;
  creator?: { name: string } | null;
  location?: { name: string } | null;
  inventory_item?: { name: string } | null;
  attachments?: { id: number; original_name: string }[];
};

function list<T>(json: unknown): T[] {
  if (Array.isArray(json)) return json as T[];
  const data = (json as { data?: unknown } | null)?.data;
  if (Array.isArray(data)) return data as T[];
  const nested = (data as { data?: unknown } | undefined)?.data;
  return Array.isArray(nested) ? (nested as T[]) : [];
}

/** Proyek aktif organisasi customer (form tiket baru). */
export async function getPortalProjects(): Promise<PortalProject[]> {
  return list<PortalProject>(await apiFetch("/portal/projects"));
}

export async function getAdminProjects(organizationId?: number): Promise<AdminProject[]> {
  const suffix = organizationId ? `?organization_id=${organizationId}` : "";
  return list<AdminProject>(await apiFetch(`/admin/projects${suffix}`));
}

function body(input: ProjectInput) {
  return JSON.stringify({ ...input, name: input.name.trim() });
}

export async function createProject(input: ProjectInput) {
  return apiFetch<{ message: string; data: AdminProject }>("/admin/projects", { method: "POST", body: body(input) });
}

export async function updateProject(id: number, input: ProjectInput) {
  return apiFetch<{ message: string; data: AdminProject }>(`/admin/projects/${id}`, { method: "PUT", body: body(input) });
}

/**
 * Pilihan di dialog proyek: organisasi, staf Viriya (calon PM), dan divisi
 * yang sudah di-attach ke organisasi (kalau organisasi dipilih).
 */
export async function getProjectFormOptions(organizationId?: number | null): Promise<{ organizations: Ref[]; staff: Ref[]; teams: Ref[] }> {
  const [orgs, users, teams] = await Promise.all([
    apiFetch("/admin/organizations"),
    apiFetch("/admin/users?role=viriyastaff"),
    organizationId ? apiFetch(`/admin/organizations/${organizationId}/teams`) : Promise.resolve(null),
  ]);

  const attached = (teams as { attached?: Ref[] } | null)?.attached ?? list<Ref>(teams);

  return {
    organizations: list<Ref>(orgs).map((o) => ({ id: o.id, name: o.name })),
    staff: list<Ref & { master_role_id?: number; is_active?: boolean; is_ceo?: boolean }>(users)
      .filter((u) => u.master_role_id === undefined || [1, 2].includes(Number(u.master_role_id)))
      // Akun nonaktif tidak bisa jadi PM (tiketnya akan menggantung).
      .filter((u) => u.is_active !== false)
      // Revisi B9b: CEO tidak bisa menjadi PM proyek.
      .filter((u) => !u.is_ceo)
      .map((u) => ({ id: u.id, name: u.name })),
    teams: attached.map((t) => ({ id: t.id, name: t.name })),
  };
}

export async function getDistribution(doneDays = 1): Promise<Distribution> {
  const res = await apiFetch<{ data?: Distribution }>(`/portal/distribution${doneDays > 1 ? `?done_days=${doneDays}` : ""}`);
  return res?.data ?? { waiting: [], done_today: [] };
}

export async function getTicketPreview(id: number): Promise<TicketPreview> {
  return (await apiFetch<{ data: TicketPreview }>(`/portal/tickets/${id}`)).data;
}

export async function distributeTicket(ticketId: number, teamGroupId: number) {
  return apiFetch<{ message: string; data: { pic: Ref | null; team: Ref | null; note: string | null } }>(
    `/portal/tickets/${ticketId}/distribute`,
    { method: "POST", body: JSON.stringify({ team_group_id: teamGroupId }) }
  );
}

/** Angka kartu Projects (Admin). */
export function projectStats(rows: AdminProject[]) {
  return {
    total: rows.length,
    withPm: rows.filter((p) => p.pm).length,
    withoutPm: rows.filter((p) => !p.pm).length,
    active: rows.filter((p) => p.is_active).length,
  };
}

/** Angka kartu Distribusi Tiket. */
export function distributionStats(d: Distribution) {
  return { waiting: d.waiting.length, doneToday: d.done_today.length, projects: d.project_count ?? 0 };
}
