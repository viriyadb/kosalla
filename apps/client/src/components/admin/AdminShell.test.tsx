import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { User } from "@/types";
import { AdminShell } from "./AdminShell";
import { adminNav, adminTitles } from "./admin-modules";

const route = vi.hoisted(() => ({ path: "/admin", push: vi.fn() }));
const auth = vi.hoisted(() => ({ logout: vi.fn() }));

vi.mock("next/navigation", () => ({ usePathname: () => route.path, useRouter: () => ({ push: route.push }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/auth", () => ({ logout: () => auth.logout() }));
vi.mock("@/lib/fonts", () => ({ onest: { variable: "font-onest-var" } }));
vi.mock("@/components/ViriyaLogo", () => ({ ViriyaLogo: () => null }));

const user = { name: "Admin Uji", roles: ["superadmin"] } as unknown as User;

function open(path = "/admin") {
  route.path = path;
  const { container } = render(
    <AdminShell user={user}>
      <p>isi halaman</p>
    </AdminShell>
  );
  return {
    root: container.firstElementChild as HTMLElement,
    aside: container.querySelector("aside") as HTMLElement,
    nav: screen.getByRole("navigation", { name: "Menu admin" }),
  };
}

beforeEach(() => {
  localStorage.clear();
  route.push.mockReset();
  auth.logout.mockReset().mockResolvedValue(undefined);
});
afterEach(cleanup);

describe("AdminShell: tema dan istilah", () => {
  it("memakai tema dan huruf yang sama dengan portal", () => {
    const { root, aside } = open();
    expect(root.className).toContain("portal-theme");
    expect(root.className).toContain("font-onest-var");
    expect(aside.className).toContain("bg-[var(--k-petrol)]");
    expect(screen.getByText("isi halaman")).toBeTruthy();
  });

  it("menulis menu dalam bahasa Indonesia", () => {
    const { nav } = open();
    for (const group of ["Ringkasan", "Data utama", "Tim", "Asisten AI", "Lainnya"]) {
      expect(within(nav).getByText(group).className).not.toMatch(/uppercase|tracking/);
    }
    const labels = within(nav).getAllByRole("link").map((a) => a.textContent);
    expect(labels).toEqual([
      "Dasbor", "Penilaian SLA",
      "Organisasi", "Cabang", "Lokasi", "Pengguna", "Kontrak", "Katalog produk", "Produk organisasi",
      "Engineer", "Grup tim", "Anggota tim", "Tim organisasi", "Proyek",
      "Pengaturan AI", "Dokumen AI", "Percakapan Asisten", "Topik masalah",
      "Pengumuman", "Artikel pengguna", "Log error",
    ]);
    for (const old of ["Users", "External Setup", "Overview", "Logout"]) expect(screen.queryByText(old)).toBeNull();
  });

  it("judul bilah atas sama dengan nama menunya", () => {
    for (const item of adminNav.flatMap((s) => s.items)) expect(adminTitles[item.href]).toBe(item.label);
  });

  it("menandai menu halaman yang sedang dibuka", () => {
    const { nav } = open("/admin/users");
    const current = within(nav).getAllByRole("link").filter((a) => a.getAttribute("aria-current") === "page");
    expect(current.map((a) => a.textContent)).toEqual(["Pengguna"]);
    expect(current[0].className).toContain("bg-white");
    expect(screen.getByTestId("topbar-title").textContent).toBe("Pengguna");
  });
});

describe("AdminShell: satu h1 per halaman", () => {
  it("judul bilah atas bukan h1; h1 milik isi halaman", () => {
    open("/admin/users");
    expect(screen.getByTestId("topbar-title").tagName).toBe("P");
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
  });
});

describe("AdminShell: perilaku tetap", () => {
  it("tombol Keluar memanggil logout lalu membuka halaman masuk", async () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Keluar" }));
    expect(auth.logout).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(route.push).toHaveBeenCalledWith("/login"));
  });

  it("menciutkan menu dan mengingat pilihannya", () => {
    const { root, aside, nav } = open();
    fireEvent.click(screen.getByRole("button", { name: "Tutup sidebar" }));
    expect(root.className).toContain("lg:pl-[76px]");
    expect(aside.className).toContain("lg:w-[76px]");
    expect(within(nav).getByTitle("Pengguna")).toBeTruthy();
    expect(localStorage.getItem("kosalla_admin_sidebar_collapsed")).toBe("1");
  });

  it("membuka dan menutup menu HP", () => {
    const { aside } = open();
    expect(aside.className).toContain("-translate-x-full");
    fireEvent.click(screen.getByRole("button", { name: "Buka menu" }));
    expect(aside.className).not.toContain("-translate-x-full");
    fireEvent.click(screen.getByRole("button", { name: "Tutup menu" }));
    expect(aside.className).toContain("-translate-x-full");
  });

  it("bilah gulir menu tidak memakan lebar supaya kiri dan kanan simetris", () => {
    const { nav } = open();
    expect(nav.className).toContain("overflow-y-auto");
    expect(nav.className).toContain("[scrollbar-width:none]");
  });
});
