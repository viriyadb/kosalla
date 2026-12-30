import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { PortalShell, getPageInfo } from "./PortalShell";

const session = vi.hoisted(() => ({ user: {} as Record<string, unknown> }));
const route = vi.hoisted(() => ({ path: "/portal" }));

vi.mock("next/navigation", () => ({ usePathname: () => route.path, useRouter: () => ({ push: vi.fn() }) }));
const nav = vi.hoisted(() => ({ pending: "", prefetch: {} as Record<string, unknown> }));
vi.mock("next/link", async () => {
  const { createContext, useContext } = await import("react");
  const Href = createContext("");
  return {
    default: ({ href, prefetch, children, ...rest }: { href: string; prefetch?: unknown; children: React.ReactNode }) => {
      nav.prefetch[href] = prefetch;
      return (
        <Href.Provider value={href}>
          <a href={href} {...rest}>
            {children}
          </a>
        </Href.Provider>
      );
    },
    useLinkStatus: () => ({ pending: useContext(Href) === nav.pending }),
  };
});
vi.mock("@/lib/auth", () => ({ logout: vi.fn() }));
vi.mock("@/lib/fonts", () => ({ onest: { variable: "font-onest-var" } }));
const myTickets = vi.hoisted(() => ({ fn: vi.fn() }));
vi.mock("@/lib/my-tickets", () => ({ getMyTickets: (...a: unknown[]) => myTickets.fn(...a) }));
vi.mock("@/components/ViriyaLogo", () => ({ ViriyaLogo: () => null }));
vi.mock("@/components/portal/NotificationBell", () => ({ default: () => <button type="button">Notifikasi</button> }));
vi.mock("@/hooks/useClientSession", () => ({
  useClientSession: () => ({ perms: { canCreate: false, canReview: false, canPublish: false }, user: session.user }),
}));

afterEach(() => {
  cleanup();
  route.path = "/portal";
  nav.pending = "";
  nav.prefetch = {};
});

it("shows the notification bell in the topbar", () => {
  session.user = {};
  render(
    <PortalShell userName="U" userEmail="u@x" isStaff={false}>
      <div />
    </PortalShell>
  );
  expect(screen.getByRole("button", { name: "Notifikasi" })).toBeTruthy();
});

function menu(isStaff: boolean, user: Record<string, unknown>) {
  session.user = user;
  render(
    <PortalShell userName="U" userEmail="u@x" isStaff={isStaff}>
      <div />
    </PortalShell>
  );
  return {
    mine: screen.queryAllByRole("link", { name: /Tiket Saya/ }).length > 0,
    avail: screen.queryAllByRole("link", { name: /Ketersediaan PIC/ }).length > 0,
  };
}

function hasDistribution(isStaff: boolean, user: Record<string, unknown>) {
  session.user = user;
  render(
    <PortalShell userName="U" userEmail="u@x" isStaff={isStaff}>
      <div />
    </PortalShell>
  );
  const found = screen.queryAllByRole("link", { name: /Distribusi Tiket/ }).length > 0;
  cleanup();
  return found;
}

describe("PortalShell menu paket penugasan", () => {
  it("customer sees neither", () => {
    expect(menu(false, { master_role_id: 3 })).toEqual({ mine: false, avail: false });
  });

  it("engineer sees Tiket Saya only", () => {
    expect(menu(true, { master_role_id: 2, is_team_lead: false })).toEqual({ mine: true, avail: false });
  });

  it("Distribusi Tiket only for staff who are PM of an active project", () => {
    expect(hasDistribution(true, { master_role_id: 2, is_pm: true })).toBe(true);
    expect(hasDistribution(true, { master_role_id: 2, is_pm: false })).toBe(false);
    expect(hasDistribution(false, { master_role_id: 3, is_pm: true })).toBe(false);
  });

  it("team lead and superadmin also see Ketersediaan PIC", () => {
    expect(menu(true, { master_role_id: 2, is_team_lead: true })).toEqual({ mine: true, avail: true });
    cleanup();
    expect(menu(true, { master_role_id: 1 })).toEqual({ mine: true, avail: true });
  });
});

describe("PortalShell menu Penilaian SLA", () => {
  it("shows only for users who may see SLA", () => {
    for (const [user, expected] of [[{ can_see_sla: true }, true], [{ can_see_sla: false }, false]] as const) {
      session.user = user;
      render(
        <PortalShell userName="U" userEmail="u@x" isStaff>
          <div />
        </PortalShell>
      );
      expect(screen.queryAllByRole("link", { name: /Penilaian SLA/ }).length > 0).toBe(expected);
      cleanup();
    }
  });
});

describe("PortalShell judul halaman", () => {
  it("judul bilah atas bukan h1; h1 milik isi halaman", () => {
    session.user = {};
    route.path = "/portal/sla";
    render(
      <PortalShell userName="U" userEmail="u@x" isStaff>
        <div />
      </PortalShell>
    );
    const title = screen.getByTestId("topbar-title");
    expect([title.tagName, title.textContent?.trim()]).toEqual(["P", "Penilaian SLA"]);
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
  });

  it("names the Penilaian SLA page", () => {
    expect(getPageInfo("/portal/sla")).toEqual({ breadcrumb: "Portal", title: "Penilaian SLA" });
  });

  it("names the Tiket Internal pages", () => {
    expect(getPageInfo("/portal/internal-tickets")).toEqual({ breadcrumb: "Portal", title: "Tiket Internal" });
    expect(getPageInfo("/portal/internal-tickets/new")).toEqual({ breadcrumb: "Portal / Tiket Internal", title: "Buat tiket internal" });
  });

  it("menamai halaman AI sama dengan menunya", () => {
    expect(getPageInfo("/portal/ai-documents")).toEqual({ breadcrumb: "Portal", title: "Dokumen AI" });
    expect(getPageInfo("/portal/assistant-conversations")).toEqual({ breadcrumb: "Portal", title: "Percakapan Asisten" });
    expect(getPageInfo("/portal/ai-topics")).toEqual({ breadcrumb: "Portal", title: "Topik masalah" });
  });
});

describe("PortalShell menu aktif", () => {
  it.each([
    [false, "/portal/tickets/new", ["Buat tiket"]],
    [false, "/portal/tickets", ["Tiket saya"]],
    [false, "/portal/tickets/12", ["Tiket saya"]],
    [true, "/portal/tickets/new", ["Tiket"]], // staf tidak punya menu Buat tiket
  ])("isStaff=%s di %s: %j", (isStaff, path, expected) => {
    route.path = path;
    session.user = { master_role_id: isStaff ? 2 : 3 };
    render(
      <PortalShell userName="U" userEmail="u@x" isStaff={isStaff}>
        <div />
      </PortalShell>
    );
    const active = screen.getAllByRole("link").filter((a) => a.getAttribute("aria-current") === "page");
    expect(active.map((a) => a.textContent)).toEqual(expected);
    expect(screen.getAllByRole("link").filter((a) => a.className.includes("bg-teal-50"))).toEqual(active);
  });
});

describe("PortalShell menu Tiket Internal", () => {
  it("hanya untuk staf Viriya, tidak untuk customer", () => {
    for (const [isStaff, user, expected] of [
      [true, { master_role_id: 2 }, true],
      [true, { master_role_id: 1 }, true],
      [false, { master_role_id: 3 }, false],
    ] as const) {
      session.user = user;
      render(
        <PortalShell userName="U" userEmail="u@x" isStaff={isStaff}>
          <div />
        </PortalShell>
      );
      expect(screen.queryAllByRole("link", { name: /Tiket Internal/ }).length > 0).toBe(expected);
      cleanup();
    }
  });
});

describe("PortalShell redesign (tema Lacak tiket)", () => {
  it("akar memakai tema portal dan font Onest", () => {
    session.user = { master_role_id: 3 };
    const { container } = render(
      <PortalShell userName="Budi Santoso" userEmail="b@x" isStaff={false}>
        <div />
      </PortalShell>
    );
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("portal-theme");
    expect(root.className).toContain("font-onest-var");
  });

  it("menu customer berbahasa Indonesia", () => {
    session.user = { master_role_id: 3 };
    render(
      <PortalShell userName="Budi Santoso" userEmail="b@x" isStaff={false}>
        <div />
      </PortalShell>
    );
    for (const name of ["Beranda", "Tiket saya", "Buat tiket", "Pengetahuan", "Profil"]) {
      expect(screen.getAllByRole("link", { name: new RegExp(`^${name}$`) }).length).toBeGreaterThan(0);
    }
    expect(screen.queryByText("Dashboard")).toBeNull();
    expect(screen.queryByText("Create Ticket")).toBeNull();
  });

  it("staf: menu Tiket dan angka di Tiket Saya serta Distribusi", async () => {
    myTickets.fn.mockResolvedValue({ held: [{ id: 1 }, { id: 2 }, { id: 3 }], mentioned: [], awaitingDistribution: { count: 2, oldest: null } });
    session.user = { master_role_id: 2, is_pm: true };
    render(
      <PortalShell userName="Andi" userEmail="a@x" isStaff>
        <div />
      </PortalShell>
    );
    expect(screen.getByRole("link", { name: /^Tiket$/ })).toBeTruthy();
    expect(await screen.findByRole("link", { name: "Tiket Saya 3" })).toBeTruthy();
    expect(await screen.findByRole("link", { name: "Distribusi Tiket 2" })).toBeTruthy();
  });

  it("judul halaman beranda berbahasa Indonesia", () => {
    expect(getPageInfo("/portal").title).toBe("Beranda");
    expect(getPageInfo("/portal/tickets/new").title).toBe("Buat tiket");
  });
});

describe("PortalShell: pindah halaman", () => {
  const open = (isStaff: boolean) =>
    render(
      <PortalShell userName="U" userEmail="u@x" isStaff={isStaff}>
        <div />
      </PortalShell>
    );

  it("menu tidak dimuat duluan, supaya sesi tidak dicek berulang saat halaman dibuka", () => {
    session.user = { master_role_id: 2, is_pm: true, is_team_lead: true, can_see_sla: true };
    open(true);
    expect(Object.keys(nav.prefetch).length).toBeGreaterThan(8);
    expect(Object.values(nav.prefetch).every((v) => v === false)).toBe(true);
  });

  it("menu yang diklik langsung menyala dan garis muat tampil; aria-current tetap halaman yang terbuka", () => {
    route.path = "/portal/tickets";
    session.user = { master_role_id: 3 };
    nav.pending = "/portal/profile";
    const { container } = open(false);
    const lit = screen.getAllByRole("link").filter((a) => a.className.includes("bg-teal-50"));
    expect(lit.map((a) => a.textContent)).toEqual(["Profil"]);
    const current = screen.getAllByRole("link").filter((a) => a.getAttribute("aria-current") === "page");
    expect(current.map((a) => a.textContent)).toEqual(["Tiket saya"]);
    expect(container.querySelector("header [data-memuat-halaman]")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Memuat halaman…");
  });
});
