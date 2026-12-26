import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@/lib/organizations", () => ({ getOrganizations: () => Promise.resolve([{ id: 1, name: "Viriya" }]) }));
vi.mock("@/lib/locations", () => ({ getLocations: () => Promise.resolve([]) }));
vi.mock("@/lib/users", () => ({
  getUsers: () => Promise.resolve({ data: [], total: 0 }),
  getMasterRoles: () => Promise.resolve([{ id: 3, name: "custstaff" }]),
  createUser: vi.fn(),
  deleteUser: vi.fn(),
  updateUser: vi.fn(),
}));
vi.mock("@/components/admin/CeoToggle", () => ({ default: () => null }));
vi.mock("@/components/admin/AccountStatusPanel", () => ({ default: () => null }));

import UsersPage from "./page";

afterEach(() => cleanup());

describe("/admin/users: form Create User", () => {
  it("isian email dan password tidak diisi otomatis oleh browser dengan akun tersimpan milik admin", async () => {
    render(<UsersPage />);

    const email = (await screen.findByPlaceholderText("email@domain.com")) as HTMLInputElement;
    const password = screen.getByPlaceholderText("min 6 karakter") as HTMLInputElement;
    const name = screen.getByPlaceholderText("Nama user") as HTMLInputElement;

    expect(password.getAttribute("autocomplete")).toBe("new-password");
    expect(email.getAttribute("autocomplete")).toBe("off");
    expect(name.getAttribute("autocomplete")).toBe("off");
    expect(email.value).toBe("");
    expect(password.value).toBe("");
  });
});
