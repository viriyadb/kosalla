import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import ArticleBody from "./ArticleBody";

afterEach(cleanup);

const HTML = "<h1>Bagian besar</h1><p>isi</p><table><tbody><tr><td>sel</td></tr></tbody></table>";

describe("ArticleBody", () => {
  it("tabel dibungkus supaya halaman tidak bergeser ke samping", () => {
    render(<ArticleBody html={HTML} />);
    expect(screen.getByRole("table").parentElement?.className).toContain("overflow-x-auto");
  });

  it("h1 di dalam isi artikel tidak menjadi judul utama kedua", () => {
    render(<ArticleBody html={HTML} />);
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "Bagian besar" })).toBeTruthy();
  });

  it("tetap berlaku setelah digambar ulang dan setelah isi berganti", () => {
    const { rerender } = render(<ArticleBody html={HTML} />);
    rerender(<ArticleBody html={HTML} className="text-base" />);
    expect(document.querySelectorAll(".overflow-x-auto")).toHaveLength(1);
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    rerender(<ArticleBody html={"<h1>Lain</h1>" + HTML} />);
    expect(document.querySelectorAll(".overflow-x-auto")).toHaveLength(1);
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
  });
});
