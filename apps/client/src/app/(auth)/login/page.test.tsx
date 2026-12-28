import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import LoginPage, { metadata } from "./page";

const pending = new Promise<never>(() => {});
vi.mock("./login-form", () => ({
  default: () => {
    throw pending;
  },
}));
vi.mock("@/lib/fonts", () => ({ onest: { variable: "font-onest-var" } }));

afterEach(() => cleanup());

describe("LoginPage", () => {
  it("berjudul Masuk - Kosalla", () => {
    expect(metadata.title).toBe("Masuk - Kosalla");
  });

  it("menampilkan Memuat… selama formulir belum siap", () => {
    render(<LoginPage />);

    expect(screen.getByText("Memuat…")).toBeTruthy();
    expect(screen.queryByText("Loading authentication...")).toBeNull();
  });
});
