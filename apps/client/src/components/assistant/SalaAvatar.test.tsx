import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import SalaAvatar from "./SalaAvatar";

afterEach(() => cleanup());

describe("SalaAvatar", () => {
  it("menggambar wajah tunas Sala (dekoratif) dengan mata dan dua daun", () => {
    const { container } = render(<SalaAvatar size={40} />);
    const svg = container.querySelector("svg")!;
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.getAttribute("width")).toBe("40");
    expect(container.querySelectorAll(".sala-eye").length).toBe(2);
    expect(container.querySelectorAll(".sala-leaf").length).toBe(2);
    expect(svg.classList.contains("sala-thinking")).toBe(false);
  });

  it("mode berpikir menambah kelas animasi", () => {
    const { container } = render(<SalaAvatar thinking />);
    expect(container.querySelector("svg")!.classList.contains("sala-thinking")).toBe(true);
  });
});
