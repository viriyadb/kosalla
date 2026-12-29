import { it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import UnauthorizedPage from "./page";

afterEach(() => cleanup());

it("menjelaskan akses ditolak dengan tautan yang benar-benar ada", () => {
  render(<UnauthorizedPage />);
  expect(screen.getByRole("heading", { name: "Anda tidak punya akses ke halaman ini" })).toBeTruthy();
  expect(
    screen.getByText(
      "Halaman ini hanya untuk peran tertentu. Kalau menurut Anda seharusnya bisa dibuka, hubungi admin Kosalla di perusahaan Anda.",
    ),
  ).toBeTruthy();
  const beranda = screen.getByRole("link", { name: "Kembali ke Beranda" });
  expect(beranda.getAttribute("href")).toBe("/portal");
  expect(beranda.className).toContain("bg-[#0e4a4f]");
  expect(beranda.className).not.toContain("amber");
  expect(screen.getByRole("link", { name: "Buka Profil" }).getAttribute("href")).toBe("/portal/profile");
  expect(screen.queryByText("Access Denied")).toBeNull();
  expect(screen.queryByText("403")).toBeNull();
});
