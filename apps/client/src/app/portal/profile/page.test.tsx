import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
const auth = vi.hoisted(() => ({ changePassword: vi.fn(), logout: vi.fn(), updateProfile: vi.fn() }));
vi.mock("@/lib/auth", () => auth);

import ProfilePage from "./page";

const session = (master_role: string) =>
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ ok: true, me: { name: "Budi", email: "budi@uji.test", master_role } }) })
  );
const layar = () => document.body.textContent ?? "";
const INGGRIS = /Reset Password|Refresh|Role|Not specified|Current|New Password|Confirm|Cancel|Save|password/i;

beforeEach(() => {
  auth.changePassword.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("/portal/profile", () => {
  it.each([
    ["viriyastaff", "Staf Viriya"],
    ["custstaff", "Customer"],
    ["superadmin", "Superadmin"],
    ["peran_lain", "peran_lain"],
  ])("peran %s tampil sebagai %s", async (role, label) => {
    session(role);
    render(<ProfilePage />);
    expect((await screen.findByText("Peran")).parentElement?.textContent).toBe(`Peran${label}`);
  });

  it("judul Profil dan tombol berbahasa Indonesia", async () => {
    session("custstaff");
    render(<ProfilePage />);
    expect(await screen.findByRole("button", { name: "Ganti kata sandi" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Profil" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Muat ulang" })).toBeTruthy();
    expect(layar()).not.toMatch(INGGRIS);
  });

  it("dialog Ganti kata sandi: isian berbahasa Indonesia, pemeriksaan isian tetap jalan", async () => {
    session("custstaff");
    render(<ProfilePage />);
    fireEvent.click(await screen.findByRole("button", { name: "Ganti kata sandi" }));

    expect(screen.getByRole("heading", { name: "Ganti kata sandi" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Batal" })).toBeTruthy();
    expect(layar()).not.toMatch(INGGRIS);

    const simpan = () => fireEvent.click(screen.getByRole("button", { name: "Simpan kata sandi" }));
    const isi = (placeholder: string, value: string) => fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value } });
    simpan();
    expect(screen.getByText("Kata sandi lama wajib diisi.")).toBeTruthy();
    isi("Kata sandi yang dipakai sekarang", "lama-123");
    isi("Minimal 8 karakter", "baru-12345");
    isi("Tulis sekali lagi kata sandi baru", "beda-12345");
    simpan();
    expect(screen.getByText("Ulangan kata sandi baru tidak sama.")).toBeTruthy();
    expect(auth.changePassword).not.toHaveBeenCalled();

    auth.changePassword.mockReturnValue(new Promise(() => {}));
    isi("Tulis sekali lagi kata sandi baru", "baru-12345");
    simpan();
    expect(auth.changePassword).toHaveBeenCalledWith("lama-123", "baru-12345", "baru-12345");
  });
});
