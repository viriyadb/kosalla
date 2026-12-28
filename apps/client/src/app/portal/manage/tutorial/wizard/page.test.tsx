import { it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("../new/TutorialWizard", () => ({ default: () => null }));

import TutorialWizardPage from "./page";

afterEach(() => cleanup());

it("judul halaman memakai istilah Pengetahuan", () => {
  render(<TutorialWizardPage />);
  expect(screen.getByRole("heading", { name: "Wizard Pengetahuan" })).toBeTruthy();
});

it("teks berbahasa Indonesia", () => {
  render(<TutorialWizardPage />);
  expect(screen.getByRole("button", { name: "Kembali" })).toBeTruthy();
  expect(document.body.textContent).toContain("Tinjau");
  expect(document.body.textContent).not.toMatch(/Back|Review/);
});
