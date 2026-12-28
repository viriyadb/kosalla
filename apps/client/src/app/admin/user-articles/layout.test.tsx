import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const route = vi.hoisted(() => ({ path: "/admin/user-articles" }));
vi.mock("next/navigation", () => ({ usePathname: () => route.path }));

import AdminUserArticlesLayout from "./layout";

afterEach(cleanup);

const open = (path: string, children: React.ReactNode) => {
  route.path = path;
  return render(<AdminUserArticlesLayout>{children}</AdminUserArticlesLayout>);
};

describe("kerangka Artikel pengguna Admin", () => {
  it("judul dan lencana berbahasa Indonesia", () => {
    const { container } = open("/admin/user-articles", <p>isi</p>);

    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual(["Artikel pengguna"]);
    expect(screen.getByText("Akses")).toBeTruthy();
    expect(screen.getByText("isi")).toBeTruthy();
    expect(container.textContent).not.toMatch(/User Articles|Access|Workflow|review|publish/i);
  });

  it("halaman peninjau punya judul sendiri: tetap satu h1", () => {
    open("/admin/user-articles/reviewers", <h1>Peninjau artikel</h1>);

    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual(["Peninjau artikel"]);
  });
});
