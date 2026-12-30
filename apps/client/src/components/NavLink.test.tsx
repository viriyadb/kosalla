import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import NavLink from "./NavLink";
import NavProgress, { usePendingPath } from "./NavProgress";

const link = vi.hoisted(() => ({ pending: "" as string, prefetch: {} as Record<string, unknown> }));

vi.mock("next/link", async () => {
  const { createContext, useContext } = await import("react");
  const Href = createContext("");
  return {
    default: ({ href, prefetch, children, ...rest }: { href: string; prefetch?: unknown; children: React.ReactNode }) => {
      link.prefetch[href] = prefetch;
      return (
        <Href.Provider value={href}>
          <a href={href} {...rest}>
            {children}
          </a>
        </Href.Provider>
      );
    },
    useLinkStatus: () => ({ pending: useContext(Href) === link.pending }),
  };
});

beforeEach(() => {
  link.pending = "";
  link.prefetch = {};
});
afterEach(cleanup);

describe("NavLink: muat duluan", () => {
  it("tidak memuat duluan, juga saat disentuh kursor", () => {
    render(<NavLink href="/portal/tickets">Tiket</NavLink>);
    fireEvent.mouseEnter(screen.getByRole("link", { name: "Tiket" }));
    expect(link.prefetch["/portal/tickets"]).toBe(false);
  });
});

describe("NavProgress: tanda halaman sedang dimuat", () => {
  function Tujuan() {
    return <p data-testid="tujuan">{usePendingPath() ?? "-"}</p>;
  }
  const ui = (tampil = true) => (
    <>
      <NavProgress />
      <Tujuan />
      {tampil && <NavLink href="/portal/tickets?tahap=semua#atas">Tiket</NavLink>}
      <NavLink href="/portal/profile">Profil</NavLink>
    </>
  );
  const bar = (c: HTMLElement) => c.querySelector(".k-nav") as HTMLElement;

  it("diam saat tidak ada perpindahan", () => {
    const { container } = render(ui());
    expect(bar(container).hasAttribute("data-memuat-halaman")).toBe(false);
    expect(screen.getByRole("status").textContent).toBe("");
    expect(screen.getByTestId("tujuan").textContent).toBe("-");
  });

  it("menyala, terbaca pembaca layar, lalu padam setelah halaman pindah", () => {
    const { container, rerender } = render(ui());
    link.pending = "/portal/tickets?tahap=semua#atas";
    rerender(ui());
    expect(bar(container).hasAttribute("data-memuat-halaman")).toBe(true);
    expect(bar(container).getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByRole("status").textContent).toBe("Memuat halaman…");
    expect(screen.getByTestId("tujuan").textContent).toBe("/portal/tickets");

    link.pending = "";
    rerender(ui());
    expect(bar(container).hasAttribute("data-memuat-halaman")).toBe(false);
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("klik kedua menggantikan yang pertama", () => {
    const { rerender } = render(ui());
    link.pending = "/portal/tickets?tahap=semua#atas";
    rerender(ui());
    link.pending = "/portal/profile";
    rerender(ui());
    expect(screen.getByTestId("tujuan").textContent).toBe("/portal/profile");
  });

  it("padam bila tautannya hilang bersama halaman lama", () => {
    const { rerender } = render(ui());
    link.pending = "/portal/tickets?tahap=semua#atas";
    rerender(ui());
    rerender(ui(false));
    expect(screen.getByTestId("tujuan").textContent).toBe("-");
  });
});
