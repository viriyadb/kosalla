import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { KbSuggestions } from "./KbSuggestions";
import { fetchKbSuggestions } from "@/lib/kb-suggest";

vi.mock("@/lib/kb-suggest", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/kb-suggest")>()),
  fetchKbSuggestions: vi.fn(),
}));
const fetchMock = vi.mocked(fetchKbSuggestions);

const article = {
  id: 1,
  title: "Koneksi aplikasi terputus",
  slug: "koneksi-putus",
  product_name: "Oracle Database",
  excerpt: "Firewall memutus koneksi diam.",
  keywords: ["koneksi", "putus"],
};

afterEach(() => cleanup());

describe("KbSuggestions", () => {
  it("shows matching articles with a link that opens the tutorial in a new tab", async () => {
    fetchMock.mockResolvedValue([article]);
    render(<KbSuggestions subject="Koneksi putus" onSolved={() => {}} />);

    expect(await screen.findByText("Mungkin ini membantu")).toBeTruthy();
    const link = screen.getByRole("link", { name: "Baca artikel" });
    expect(link.getAttribute("href")).toBe("/portal/tutorial/koneksi-putus");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(fetchMock).toHaveBeenCalledWith("Koneksi putus");
  });

  it("highlights matched words in the excerpt too, not only the title", async () => {
    fetchMock.mockResolvedValue([{ ...article, title: "Panduan jaringan", excerpt: "Cek listener lalu restart service.", keywords: ["restart"] }]);
    render(<KbSuggestions subject="restart" onSolved={() => {}} />);

    await screen.findByText("Mungkin ini membantu");
    const marks = Array.from(document.querySelectorAll("mark")).map((m) => m.textContent);
    expect(marks).toEqual(["restart"]);
  });

  it("hides the suggestions after 'Tetap buat tiket'", async () => {
    fetchMock.mockResolvedValue([article]);
    render(<KbSuggestions subject="Koneksi putus" onSolved={() => {}} />);

    fireEvent.click(await screen.findByRole("button", { name: "Tetap buat tiket" }));

    expect(screen.queryByText("Mungkin ini membantu")).toBeNull();
  });

  it("calls onSolved after 'Masalah saya selesai'", async () => {
    fetchMock.mockResolvedValue([article]);
    const onSolved = vi.fn();
    render(<KbSuggestions subject="Koneksi putus" onSolved={onSolved} />);

    fireEvent.click(await screen.findByRole("button", { name: "Masalah saya selesai" }));

    expect(onSolved).toHaveBeenCalled();
  });

  it("renders nothing when there are no matches", async () => {
    fetchMock.mockResolvedValue([]);
    const { container } = render(<KbSuggestions subject="Sesuatu yang lain" onSolved={() => {}} />);

    await new Promise((r) => setTimeout(r, 600));
    expect(container.innerHTML).toBe("");
  });
});
