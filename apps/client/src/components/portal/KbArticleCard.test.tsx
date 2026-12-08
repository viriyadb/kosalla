import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";

vi.mock("@/lib/kb-insert", async (orig) => ({ ...(await orig<typeof import("@/lib/kb-insert")>()), getTicketArticle: vi.fn() }));

import { getTicketArticle } from "@/lib/kb-insert";
import KbArticleCard from "./KbArticleCard";

const mocked = vi.mocked(getTicketArticle);

beforeEach(() => {
  mocked.mockReset();
});
afterEach(() => cleanup());

describe("KbArticleCard", () => {
  it("expands to read the article inside the ticket", async () => {
    mocked.mockResolvedValue({ id: 3, title: "Backup harian gagal", slug: "b", body_html: "<p>Langkah 1</p>", product_name: "PostgreSQL", applies_to_version: null, published_at: null });
    render(<KbArticleCard ticketId={7} article={{ id: 3, title: "Backup harian gagal", slug: "b", product_name: "PostgreSQL" }} />);

    expect(screen.getByText("Backup harian gagal")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Baca artikel" }));

    await waitFor(() => expect(screen.getByText("Langkah 1")).toBeTruthy());
    expect(mocked).toHaveBeenCalledWith(7, 3);
    fireEvent.click(screen.getByRole("button", { name: "Tutup artikel" }));
    expect(screen.queryByText("Langkah 1")).toBeNull();
  });

  it("shows a load error", async () => {
    mocked.mockRejectedValue(new Error("Not found"));
    render(<KbArticleCard ticketId={7} article={{ id: 3, title: "X", slug: "x", product_name: null }} />);

    fireEvent.click(screen.getByRole("button", { name: "Baca artikel" }));

    await waitFor(() => expect(screen.getByText("Not found")).toBeTruthy());
  });
});
