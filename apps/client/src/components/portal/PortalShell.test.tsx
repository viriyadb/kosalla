import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { PortalShell, getPageInfo } from "./PortalShell";

const session = vi.hoisted(() => ({ user: {} as Record<string, unknown> }));

vi.mock("next/navigation", () => ({ usePathname: () => "/portal", useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/auth", () => ({ logout: vi.fn() }));
vi.mock("@/components/ViriyaLogo", () => ({ ViriyaLogo: () => null }));
vi.mock("@/components/portal/NotificationBell", () => ({ default: () => <button type="button">Notifikasi</button> }));
vi.mock("@/hooks/useClientSession", () => ({
  useClientSession: () => ({ perms: { canCreate: false, canReview: false, canPublish: false }, user: session.user }),
}));

afterEach(() => cleanup());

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
  it("names the Penilaian SLA page", () => {
    expect(getPageInfo("/portal/sla")).toEqual({ breadcrumb: "Portal", title: "Penilaian SLA" });
  });

  it("names the Tiket Internal pages", () => {
    expect(getPageInfo("/portal/internal-tickets")).toEqual({ breadcrumb: "Portal", title: "Tiket Internal" });
    expect(getPageInfo("/portal/internal-tickets/new")).toEqual({ breadcrumb: "Portal / Tiket Internal", title: "Buat tiket internal" });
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
