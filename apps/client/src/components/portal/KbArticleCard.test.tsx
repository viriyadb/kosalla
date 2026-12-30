import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import KbArticleCard from "./KbArticleCard";

afterEach(() => cleanup());

const article = { id: 3, title: "Backup harian gagal", slug: "backup-gagal", product_name: "PostgreSQL" };

describe("KbArticleCard", () => {
  it("shows the title and product, and opens the full article page in a new tab", () => {
    render(<KbArticleCard article={article} organizationId={12} />);

    expect(screen.getByText("Backup harian gagal")).toBeTruthy();
    expect(screen.getByText("Artikel Pengetahuan · PostgreSQL")).toBeTruthy();
    const link = screen.getByRole("link", { name: /Baca artikel/ });
    // org_id ikut supaya staf Viriya boleh membuka artikel produk milik organisasi tiket.
    expect(link.getAttribute("href")).toBe("/portal/tutorial/backup-gagal?org_id=12");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noreferrer");
  });

  it("di HP tombol turun ke bawah judul supaya tidak menimpanya", () => {
    const { container } = render(<KbArticleCard article={article} />);

    const card = container.firstElementChild as HTMLElement;
    expect(card.classList.contains("max-sm:flex-col")).toBe(true);
  });

  it("links without org_id when the organisation is unknown", () => {
    render(<KbArticleCard article={article} />);

    expect(screen.getByRole("link", { name: /Baca artikel/ }).getAttribute("href")).toBe("/portal/tutorial/backup-gagal");
  });
});
