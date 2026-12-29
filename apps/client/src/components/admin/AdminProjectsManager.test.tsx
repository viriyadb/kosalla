import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor, within } from "@testing-library/react";
import AdminProjectsManager from "./AdminProjectsManager";
import { expectCardsOnPhone } from "@/test/responsive";
import { createProject, getAdminProjects, getProjectFormOptions, updateProject, type AdminProject } from "@/lib/projects";

vi.mock("@/lib/projects", async (orig) => {
  const real = await orig<typeof import("@/lib/projects")>();
  return { ...real, getAdminProjects: vi.fn(), getProjectFormOptions: vi.fn(), createProject: vi.fn(), updateProject: vi.fn() };
});

const existing: AdminProject = {
  id: 9,
  name: "Migrasi Data Gudang",
  is_active: true,
  organization: { id: 5, name: "PT Sinar Logistik" },
  pm: { id: 7, name: "Rina Kartika" },
  team_groups: [{ id: 3, name: "Divisi Database" }],
};

beforeEach(() => {
  vi.mocked(getAdminProjects).mockReset().mockResolvedValue([existing]);
  vi.mocked(getProjectFormOptions).mockReset().mockResolvedValue({
    organizations: [{ id: 5, name: "PT Sinar Logistik" }],
    staff: [{ id: 7, name: "Rina Kartika" }],
    teams: [
      { id: 3, name: "Divisi Database" },
      { id: 4, name: "Divisi Aplikasi" },
    ],
  });
  vi.mocked(createProject).mockReset().mockResolvedValue({ message: "ok", data: existing });
  vi.mocked(updateProject).mockReset().mockResolvedValue({ message: "ok", data: existing });
});
afterEach(() => cleanup());

describe("AdminProjectsManager", () => {
  it("lists projects with organisation, PM, divisions and status", async () => {
    render(<AdminProjectsManager />);

    const row = (await screen.findByText("Migrasi Data Gudang")).closest("tr") as HTMLElement;
    expect(within(row).getByText("PT Sinar Logistik")).toBeTruthy();
    expect(within(row).getByText("Rina Kartika")).toBeTruthy();
    expect(within(row).getByText("Divisi Database")).toBeTruthy();
    expect(within(row).getByText("Aktif")).toBeTruthy();
  });

  it("creates a project with organisation, PM and divisions", async () => {
    render(<AdminProjectsManager />);
    await screen.findByText("Migrasi Data Gudang");

    fireEvent.click(screen.getByRole("button", { name: "Tambah proyek" }));
    fireEvent.change(await screen.findByLabelText("Organisasi"), { target: { value: "5" } });
    fireEvent.change(screen.getByLabelText("Nama proyek"), { target: { value: "Core Banking" } });
    fireEvent.change(screen.getByLabelText("PM (opsional)"), { target: { value: "7" } });
    fireEvent.click(await screen.findByLabelText("Divisi Aplikasi"));
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    await waitFor(() =>
      expect(createProject).toHaveBeenCalledWith({ organization_id: 5, name: "Core Banking", pm_user_id: 7, team_group_ids: [4], is_active: true })
    );
  });

  it("edits an existing project: remove PM and deactivate", async () => {
    render(<AdminProjectsManager />);
    const row = (await screen.findByText("Migrasi Data Gudang")).closest("tr") as HTMLElement;

    fireEvent.click(within(row).getByRole("button", { name: "Ubah" }));
    fireEvent.change(await screen.findByLabelText("PM (opsional)"), { target: { value: "" } });
    fireEvent.click(screen.getByLabelText("Aktif"));
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    await waitFor(() =>
      expect(updateProject).toHaveBeenCalledWith(9, { organization_id: 5, name: "Migrasi Data Gudang", pm_user_id: null, team_group_ids: [3], is_active: false })
    );
  });

  it("shows projects as cards on phones (revisi T6)", async () => {
    render(<AdminProjectsManager />);
    const row = (await screen.findByText("Migrasi Data Gudang")).closest("tr") as HTMLElement;
    expectCardsOnPhone(row.closest("table"));
  });

  it("warns where the waiting tickets go when the PM changes (revisi B5)", async () => {
    vi.mocked(getAdminProjects).mockResolvedValue([{ ...existing, waiting_count: 1 }]);
    vi.mocked(getProjectFormOptions).mockResolvedValue({
      organizations: [{ id: 5, name: "PT Sinar Logistik" }],
      staff: [{ id: 7, name: "Rina Kartika" }, { id: 8, name: "Dina DBA" }],
      teams: [{ id: 3, name: "Divisi Database" }],
    });
    render(<AdminProjectsManager />);
    const row = (await screen.findByText("Migrasi Data Gudang")).closest("tr") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "Ubah" }));
    const pm = await screen.findByLabelText("PM (opsional)");
    await screen.findByRole("option", { name: "Dina DBA" });

    expect(screen.queryByText(/menunggu distribusi di proyek ini/)).toBeNull();
    fireEvent.change(pm, { target: { value: "8" } });
    expect(screen.getByText("1 tiket masih menunggu distribusi di proyek ini.")).toBeTruthy();
    expect(screen.getByText(/pindah ke antrean Dina DBA/)).toBeTruthy();

    fireEvent.change(pm, { target: { value: "" } });
    expect(screen.getByText(/diarahkan ke divisi produknya dan mendapat PIC otomatis/)).toBeTruthy();
  });

  it("puts Batal then Simpan on the right of the project dialog (revisi T11)", async () => {
    render(<AdminProjectsManager />);
    fireEvent.click(await screen.findByRole("button", { name: "Tambah proyek" }));
    const simpan = await screen.findByRole("button", { name: "Simpan" });
    const footer = simpan.parentElement as HTMLElement;
    expect(footer.className.split(/\s+/)).toContain("justify-end");
    expect(within(footer).getAllByRole("button").map((b) => b.textContent)).toEqual(["Batal", "Simpan"]);
  });
});
