import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import PageTitle from "./PageTitle";

afterEach(cleanup);

describe("PageTitle", () => {
  it("judul h1 40 px (32 px di layar sempit), penjelas, dan aksi", () => {
    render(<PageTitle title="Dokumen AI" subtitle="Sumber jawaban AI." action={<button type="button">Unggah</button>} />);

    const h1 = screen.getByRole("heading", { level: 1, name: "Dokumen AI" });
    for (const cls of ["text-[32px]", "sm:text-[40px]", "font-extrabold", "leading-[1.05]", "tracking-[-0.035em]", "text-[var(--k-ink)]"]) {
      expect(h1.className.split(" ")).toContain(cls);
    }
    const subtitle = screen.getByText("Sumber jawaban AI.");
    for (const cls of ["mt-2", "max-w-[620px]", "text-[15px]", "text-[var(--k-muted)]"]) expect(subtitle.className.split(" ")).toContain(cls);
    expect(screen.getByRole("button", { name: "Unggah" })).toBeTruthy();
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("remah roti di atas judul: butir terakhir halaman ini, tanpa tautan", () => {
    render(<PageTitle title="Buat tiket" breadcrumb={[{ label: "Tiket saya", href: "/portal/tickets" }, { label: "Buat tiket", href: "/portal/tickets/new" }]} />);

    const nav = screen.getByRole("navigation", { name: "Remah roti" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([["Tiket saya", "/portal/tickets"]]);
    expect(within(nav).getByText("Buat tiket").getAttribute("aria-current")).toBe("page");
    expect(nav.compareDocumentPosition(screen.getByRole("heading", { level: 1 })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
