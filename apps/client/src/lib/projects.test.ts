import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import {
  createProject,
  distributeTicket,
  getAdminProjects,
  getDistribution,
  getPortalProjects,
  getProjectFormOptions,
  updateProject,
  projectStats,
  distributionStats
} from "./projects";

const mocked = vi.mocked(apiFetch);

beforeEach(() => {
  mocked.mockReset();
});

describe("lib/projects", () => {
  it("lists portal projects for the customer form", async () => {
    mocked.mockResolvedValue({ data: [{ id: 1, name: "Migrasi", pm_name: "Rina" }] });
    expect(await getPortalProjects()).toEqual([{ id: 1, name: "Migrasi", pm_name: "Rina" }]);
    expect(mocked).toHaveBeenCalledWith("/portal/projects");
  });

  it("lists admin projects, optionally per organisation", async () => {
    mocked.mockResolvedValue({ data: [] });
    await getAdminProjects();
    await getAdminProjects(5);
    expect(mocked.mock.calls.map((c) => c[0])).toEqual(["/admin/projects", "/admin/projects?organization_id=5"]);
  });

  it("creates and updates with team ids and null PM", async () => {
    mocked.mockResolvedValue({ message: "ok", data: {} });
    const input = { organization_id: 5, name: " Migrasi ", pm_user_id: null, team_group_ids: [3, 4], is_active: true };

    await createProject(input);
    await updateProject(9, input);

    expect(mocked.mock.calls[0][0]).toBe("/admin/projects");
    expect(mocked.mock.calls[0][1]?.method).toBe("POST");
    expect(JSON.parse(String(mocked.mock.calls[0][1]?.body))).toEqual({ ...input, name: "Migrasi" });
    expect(mocked.mock.calls[1][0]).toBe("/admin/projects/9");
    expect(mocked.mock.calls[1][1]?.method).toBe("PUT");
  });

  it("loads form options: organisations, staff, and the organisation's attached teams", async () => {
    mocked.mockImplementation(async (path: string) => {
      if (path === "/admin/organizations") return { data: [{ id: 5, name: "PT A" }] };
      if (path.startsWith("/admin/users")) return { data: [{ id: 7, name: "Rina", master_role_id: 2, is_active: true }, { id: 8, name: "Cust", master_role_id: 3 }, { id: 9, name: "Sudah keluar", master_role_id: 2, is_active: false }, { id: 10, name: "Bambang CEO", master_role_id: 2, is_ceo: true }] };
      if (path === "/admin/organizations/5/teams") return { attached: [{ id: 3, name: "Divisi Database" }] };
      return null;
    });

    const opts = await getProjectFormOptions(5);

    expect(opts.organizations).toEqual([{ id: 5, name: "PT A" }]);
    expect(opts.staff).toEqual([{ id: 7, name: "Rina" }]);
    expect(opts.teams).toEqual([{ id: 3, name: "Divisi Database" }]);
  });

  it("gets the PM queue and distributes a ticket", async () => {
    mocked.mockResolvedValueOnce({ data: { waiting: [{ id: 1 }], done_today: [] } });
    expect(await getDistribution()).toEqual({ waiting: [{ id: 1 }], done_today: [] });
    expect(mocked).toHaveBeenLastCalledWith("/portal/distribution");

    mocked.mockResolvedValueOnce({ message: "ok", data: { pic: { id: 2, name: "Sari" } } });
    await distributeTicket(11, 3);
    expect(mocked).toHaveBeenLastCalledWith("/portal/tickets/11/distribute", { method: "POST", body: JSON.stringify({ team_group_id: 3 }) });
  });
});

describe("card numbers", () => {
  it("summarises projects", () => {
    const p = (id: number, pm: boolean, active: boolean) =>
      ({ id, name: `P${id}`, is_active: active, organization: null, pm: pm ? { id: 9, name: "Rina" } : null, team_groups: [] });
    expect(projectStats([p(1, true, true), p(2, false, true), p(3, false, false)])).toEqual({ total: 3, withPm: 1, withoutPm: 2, active: 2 });
  });

  it("summarises the distribution queue", () => {
    const w = { id: 1, ticket_number: null, subject: "x", priority: "high", created_at: null, organization: null, project: "A", team_groups: [] };
    expect(distributionStats({ waiting: [w, { ...w, id: 2, priority: "normal" }], done_today: [{ ticket_id: 3, ticket_number: null, team: null, pic: null }], project_count: 2 }))
      .toEqual({ waiting: 2, doneToday: 1, projects: 2 });
    expect(distributionStats({ waiting: [], done_today: [] }).projects).toBe(0);
  });
});
