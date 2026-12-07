import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { PortalShell } from "./PortalShell";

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
vi.mock("@/hooks/useClientSession", () => ({
  useClientSession: () => ({ perms: { canCreate: false, canReview: false, canPublish: false }, user: session.user }),
}));

afterEach(() => cleanup());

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

describe("PortalShell menu paket penugasan", () => {
  it("customer sees neither", () => {
    expect(menu(false, { master_role_id: 3 })).toEqual({ mine: false, avail: false });
  });

  it("engineer sees Tiket Saya only", () => {
    expect(menu(true, { master_role_id: 2, is_team_lead: false })).toEqual({ mine: true, avail: false });
  });

  it("team lead and superadmin also see Ketersediaan PIC", () => {
    expect(menu(true, { master_role_id: 2, is_team_lead: true })).toEqual({ mine: true, avail: true });
    cleanup();
    expect(menu(true, { master_role_id: 1 })).toEqual({ mine: true, avail: true });
  });
});
