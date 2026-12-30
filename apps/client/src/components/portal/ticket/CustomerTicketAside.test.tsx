import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useLinkStatus: () => ({ pending: false }),
}));

import CustomerTicketAside from "./CustomerTicketAside";

afterEach(() => cleanup());

const article = (id: number, title: string) => ({ id, title, slug: `a-${id}`, product_name: "Oracle DB" });

describe("CustomerTicketAside", () => {
  it("Tentang tiket ini + artikel terkait tanpa duplikat", () => {
    render(
      <CustomerTicketAside
        productName="Oracle DB"
        projectName="Gudang Tahap 2"
        handlerName="Andi Engineer"
        priority="high"
        createdAt="2026-12-18T01:00:00Z"
        firstReplyAt="2026-12-18T02:30:00Z"
        articles={[article(1, "Reset password user database"), article(2, "Cek tablespace"), article(1, "Reset password user database")]}
      />,
    );

    expect(screen.getByRole("heading", { level: 2, name: "Tentang tiket ini" })).toBeTruthy();
    expect(screen.getByText("Oracle DB")).toBeTruthy();
    expect(screen.getByText("Gudang Tahap 2")).toBeTruthy();
    expect(screen.getByText("Andi Engineer")).toBeTruthy();
    expect(screen.getByText("Tinggi")).toBeTruthy();
    expect(screen.getByText("1j 30m setelah tiket dibuat")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Artikel terkait" })).toBeTruthy();
    expect(screen.getAllByRole("link", { name: "Reset password user database" })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Cek tablespace" }).getAttribute("href")).toBe("/portal/tutorial/a-2");
    expect(document.body.textContent).not.toMatch(/SLA/);
  });

  it("balasan pertama lebih dari sehari ditulis dengan hari; label sama dengan sisi staf; tanpa istilah staf", () => {
    render(
      <CustomerTicketAside
        productName="Oracle DB"
        projectName={null}
        handlerName={null}
        priority={null}
        createdAt="2026-12-01T00:00:00Z"
        firstReplyAt="2026-12-12T22:59:00Z"
        articles={[]}
      />,
    );

    expect(screen.getByText("11 hari 22 jam setelah tiket dibuat")).toBeTruthy();
    expect(screen.getByText("Produk").className).toContain("text-[13px]");
    expect(document.body.textContent).not.toMatch(/SLA|jam pengerjaan|catatan internal/i);
  });

  it("balasan pertama dibulatkan ke bawah, sama dengan baris fakta staf", () => {
    render(
      <CustomerTicketAside
        productName="Oracle DB"
        projectName={null}
        handlerName={null}
        priority={null}
        createdAt="2026-12-18T01:00:00Z"
        firstReplyAt="2026-12-18T01:24:40Z"
        articles={[]}
      />,
    );

    expect(screen.getByText("24 mnt setelah tiket dibuat")).toBeTruthy();
  });

  it("tanpa proyek, belum ditangani, belum dibalas, tanpa artikel", () => {
    render(
      <CustomerTicketAside
        productName={null}
        projectName={null}
        handlerName={null}
        priority={null}
        createdAt="2026-12-18T01:00:00Z"
        firstReplyAt={null}
        articles={[]}
      />,
    );

    expect(screen.queryByText("Proyek")).toBeNull();
    expect(screen.getByText("Menunggu engineer")).toBeTruthy();
    expect(screen.getByText("Belum ada")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Artikel terkait" })).toBeNull();
  });
});
