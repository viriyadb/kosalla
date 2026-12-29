import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({ usePathname: () => "/admin", useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/auth", () => ({ logout: vi.fn() }));
vi.mock("@/lib/fonts", () => ({ onest: { variable: "font-onest-var" } }));
vi.mock("@/components/ViriyaLogo", () => ({ ViriyaLogo: () => null }));
vi.mock("@/components/admin/DashboardOverview", () => ({ DashboardOverview: () => <p>ringkasan tiket</p> }));
vi.mock("@/components/admin/TicketStatsPanel", () => ({ default: () => <p>statistik tiket</p> }));
vi.mock("@/components/admin/ContractAttentionTile", () => ({ default: () => <p>pengingat kontrak</p> }));
vi.mock("@/components/ai-topics/TopTopicsCard", () => ({ default: () => <p>topik teratas</p> }));

import { AdminShell } from "@/components/admin/AdminShell";
import { externalModules, internalModules } from "@/components/admin/admin-modules";
import AdminPage from "./page";

afterEach(cleanup);

function buka() {
  render(
    <AdminShell user={null}>
      <AdminPage />
    </AdminShell>
  );
}
const kartu = () => screen.queryAllByRole("heading", { level: 3 }).map((h) => h.textContent);
const cari = (value: string) => fireEvent.change(screen.getByPlaceholderText("Cari modul..."), { target: { value } });

describe("/admin", () => {
  it("berjudul Dasbor, memuat semua bagian, tanpa teks Inggris lama", () => {
    buka();
    const judul = screen.getAllByRole("heading", { level: 1, name: "Dasbor" });
    expect(judul.some((h) => h.className.includes("text-[40px]"))).toBe(true);
    for (const isi of ["ringkasan tiket", "statistik tiket", "pengingat kontrak", "topik teratas"]) expect(screen.getByText(isi)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Dashboard|Setup|Client Facing|Team Management|real-time/i);
  });

  it("judul bagian sama dengan menu dan semua modul punya kartu", () => {
    buka();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Data customer", "Tim internal"]);
    expect(kartu()).toEqual([...externalModules, ...internalModules].map((m) => m.title));
  });

  it("Cari modul menemukan modul dari nama Indonesianya", () => {
    buka();
    cari("Kontrak");
    expect(kartu()).toEqual(["Kontrak"]);
    cari("grup tim");
    expect(kartu()).toEqual(["Grup tim"]);
    cari("zzz");
    expect(kartu()).toEqual([]);
    expect(screen.getByText(/Tidak ada modul yang cocok dengan/)).toBeTruthy();
  });
});
