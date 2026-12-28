import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { internalModules } from "./admin-modules";
import { StatusDonut } from "./StatusDonut";

afterEach(cleanup);

it("kartu Engineer menjelaskan isi halamannya", () => {
  expect(internalModules.find((m) => m.href === "/admin/engineers")?.description).toBe("Profil engineer: jabatan, tingkat, dan telepon");
});

it("lingkaran status: Total tiket", () => {
  render(<StatusDonut slices={[]} total={3} />);
  expect(screen.getByText("Total tiket")).toBeTruthy();
});
