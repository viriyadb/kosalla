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
