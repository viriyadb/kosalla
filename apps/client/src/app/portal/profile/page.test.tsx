import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
const auth = vi.hoisted(() => ({ changePassword: vi.fn(), logout: vi.fn(), updateProfile: vi.fn() }));
vi.mock("@/lib/auth", () => auth);

import ProfilePage from "./page";

const session = (master_role: string, lain: Record<string, unknown> = {}) =>
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ ok: true, me: { name: "Budi", email: "budi@uji.test", master_role, ...lain } }) })
  );
const layar = () => document.body.textContent ?? "";
const INGGRIS = /Reset Password|Refresh|Role|Not specified|Current|New Password|Confirm|Cancel|Save|password/i;

beforeEach(() => {
  auth.changePassword.mockReset();
  auth.updateProfile.mockReset();
  auth.logout.mockReset();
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
    expect((await screen.findByText("Peran")).nextElementSibling?.textContent).toBe(label);
  });

  it("judul Profil dan tombol berbahasa Indonesia", async () => {
    session("custstaff");
    render(<ProfilePage />);
    expect(await screen.findByRole("button", { name: "Ganti kata sandi" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Profil" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Muat ulang" })).toBeTruthy();
    expect(layar()).not.toMatch(INGGRIS);
  });

  it("Data akun: dl berisi empat baris, nilai kosong tertulis Belum diisi", async () => {
    session("custstaff", { organization: { id: 4, name: "PT Sinar Niaga" }, location: { id: 2, name: "Gudang Cikarang" } });
    const { container } = render(<ProfilePage />);
    await screen.findByText("Budi");
    const isi = () => Array.from(container.querySelectorAll("dl dt")).map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]);
    expect(isi()).toEqual([["Nama", "Budi"], ["Email", "budi@uji.test"], ["Peran", "Customer"], ["Organisasi", "PT Sinar Niaga"]]);
    expect(layar()).toContain("Gudang Cikarang");
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Data akun", "Data kontak", "Kata sandi"]);
    cleanup();

    session("custstaff", { email: null });
    const kosong = render(<ProfilePage />);
    await screen.findByText("Budi");
    expect(Array.from(kosong.container.querySelectorAll("dl dd")).map((d) => d.textContent)).toEqual(["Budi", "Belum diisi", "Customer", "Belum diisi"]);
  });

  it("gagal dimuat: pesan tampil dan data tidak ditulis 'Belum diisi'", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 500 }));
    render(<ProfilePage />);
    expect((await screen.findByRole("alert")).textContent).toContain("Gagal memuat profil (500)");
    expect(layar()).not.toContain("Belum diisi");
  });

  it("Data kontak: Simpan mengirim empat isian yang sama, isian kosong jadi null", async () => {
    session("custstaff", { phone: "0811", city: "Bandung" });
    auth.updateProfile.mockResolvedValue({ user: { phone: "0812", city: "Bandung" } });
    render(<ProfilePage />);
    await screen.findByText("Budi");
    const telepon = screen.getByLabelText("Nomor telepon") as HTMLInputElement;
    expect(telepon.value).toBe("0811");
    fireEvent.change(telepon, { target: { value: "0812abc" } });
    fireEvent.change(screen.getByLabelText("Kode pos"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect((await screen.findByRole("status")).textContent).toBe("Profil berhasil diperbarui.");
    expect(auth.updateProfile).toHaveBeenCalledWith({ phone: "0812", address_line: null, city: "Bandung", postal_code: null });

    auth.updateProfile.mockRejectedValue(new Error("Server sedang bermasalah."));
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Server sedang bermasalah.");
  });

  it("formulir Ganti kata sandi: isian berbahasa Indonesia, pemeriksaan isian tetap jalan", async () => {
    session("custstaff");
    render(<ProfilePage />);
    fireEvent.click(await screen.findByRole("button", { name: "Ganti kata sandi" }));

    expect(screen.queryByRole("button", { name: "Ganti kata sandi" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByLabelText("Kata sandi lama"));
    expect(screen.getByRole("button", { name: "Batal" })).toBeTruthy();
    expect(screen.getByText("Minimal 8 karakter, berisi huruf besar, huruf kecil, angka, dan simbol.")).toBeTruthy();
    expect(layar()).not.toMatch(INGGRIS);

    const simpan = () => fireEvent.click(screen.getByRole("button", { name: "Simpan kata sandi" }));
    const isi = (placeholder: string, value: string) => fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value } });
    simpan();
    expect(screen.getByRole("alert").textContent).toBe("Kata sandi lama wajib diisi.");
    expect(screen.getByLabelText("Kata sandi lama").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByLabelText("Kata sandi lama").getAttribute("aria-describedby")).toBe(screen.getByRole("alert").id);
    isi("Kata sandi yang dipakai sekarang", "lama-123");
    isi("Minimal 8 karakter", "baru-12345");
    isi("Tulis sekali lagi kata sandi baru", "beda-12345");
    simpan();
    expect(screen.getByRole("alert").textContent).toBe("Ulangan kata sandi baru tidak sama.");
    expect(screen.getByLabelText("Ulangi kata sandi baru").getAttribute("aria-invalid")).toBe("true");
    expect(auth.changePassword).not.toHaveBeenCalled();

    auth.changePassword.mockReturnValue(new Promise(() => {}));
    isi("Tulis sekali lagi kata sandi baru", "baru-12345");
    simpan();
    expect(auth.changePassword).toHaveBeenCalledWith("lama-123", "baru-12345", "baru-12345");
  });

  it("kata sandi ditolak server: pesannya tampil dan isian tetap ada; Batal menutup formulir", async () => {
    session("custstaff");
    auth.changePassword.mockRejectedValue(new Error("Kata sandi lama salah."));
    render(<ProfilePage />);
    fireEvent.click(await screen.findByRole("button", { name: "Ganti kata sandi" }));
    const isi = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
    isi("Kata sandi lama", "lama-123");
    isi("Kata sandi baru", "baru-12345");
    isi("Ulangi kata sandi baru", "baru-12345");
    fireEvent.click(screen.getByRole("button", { name: "Simpan kata sandi" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Kata sandi lama salah.");
    expect((screen.getByLabelText("Kata sandi baru") as HTMLInputElement).value).toBe("baru-12345");
    expect(auth.logout).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    expect(screen.queryByLabelText("Kata sandi lama")).toBeNull();
    expect(screen.getByRole("button", { name: "Ganti kata sandi" })).toBeTruthy();
  });

  it("berhasil: pesan role=status, lalu keluar supaya masuk lagi", async () => {
    session("custstaff");
    auth.changePassword.mockResolvedValue({});
    auth.logout.mockReturnValue(new Promise(() => {}));
    render(<ProfilePage />);
    fireEvent.click(await screen.findByRole("button", { name: "Ganti kata sandi" }));
    for (const [label, value] of [["Kata sandi lama", "lama-123"], ["Kata sandi baru", "baru-12345"], ["Ulangi kata sandi baru", "baru-12345"]]) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    fireEvent.click(screen.getByRole("button", { name: "Simpan kata sandi" }));
    expect((await screen.findByRole("status")).textContent).toBe("Kata sandi berhasil diganti. Silakan masuk lagi.");
    expect(auth.logout).toHaveBeenCalledTimes(1);
  });
});
