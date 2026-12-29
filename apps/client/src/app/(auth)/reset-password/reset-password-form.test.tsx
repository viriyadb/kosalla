import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import ResetPasswordForm from "./reset-password-form";
import { resetPassword } from "@/lib/password-reset";

let params = new URLSearchParams();
vi.mock("next/navigation", () => ({ useSearchParams: () => params }));
vi.mock("@/lib/password-reset", () => ({ requestPasswordReset: vi.fn(), resetPassword: vi.fn() }));
vi.mock("@/components/ViriyaLogo", () => ({ ViriyaLogo: () => null }));
vi.mock("@/lib/fonts", () => ({ onest: { variable: "font-onest-var" } }));

const reset = vi.mocked(resetPassword);

function type(password: string, confirmation = password) {
  fireEvent.change(screen.getByLabelText("Password baru"), { target: { value: password } });
  fireEvent.change(screen.getByLabelText("Ulangi password"), { target: { value: confirmation } });
}

const saveButton = () => screen.getByRole("button", { name: "Simpan password" }) as HTMLButtonElement;

beforeEach(() => {
  reset.mockReset();
  params = new URLSearchParams("token=tok123&email=andi%2Btest%40viriya.co.id");
});
afterEach(() => cleanup());

describe("ResetPasswordForm", () => {
  it("shows the invalid-link state when the token is missing", () => {
    params = new URLSearchParams("email=andi%40viriya.co.id");
    render(<ResetPasswordForm />);

    expect(screen.getByText(/Tautan ini sudah tidak berlaku/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Minta tautan baru" }).getAttribute("href")).toBe("/forgot-password");
    expect(screen.queryByLabelText("Password baru")).toBeNull();
  });

  it("treats a link whose email was cut short as invalid", () => {
    params = new URLSearchParams("token=tok123&email=cust");
    render(<ResetPasswordForm />);

    expect(screen.getByText(/Tautan ini sudah tidak berlaku/)).toBeTruthy();
    expect(screen.queryByLabelText("Password baru")).toBeNull();
  });

  it("shows and hides each password with the eye button", () => {
    render(<ResetPasswordForm />);
    const input = screen.getByLabelText("Password baru") as HTMLInputElement;
    const repeat = screen.getByLabelText("Ulangi password") as HTMLInputElement;
    expect([input.type, repeat.type]).toEqual(["password", "password"]);

    fireEvent.click(screen.getByRole("button", { name: "Tampilkan password baru" }));
    expect(input.type).toBe("text");
    expect(repeat.type).toBe("password");

    fireEvent.click(screen.getByRole("button", { name: "Sembunyikan password baru" }));
    expect(input.type).toBe("password");

    fireEvent.click(screen.getByRole("button", { name: "Tampilkan ulangi password" }));
    expect(repeat.type).toBe("text");
  });

  it("warns about a leading or trailing space but still allows saving it", () => {
    render(<ResetPasswordForm />);

    type("Kasir#2026");
    expect(screen.queryByText(/Password diawali spasi/)).toBeNull();

    type(" Kasir#2026");
    expect(screen.getByText("Password diawali spasi. Spasi ikut menjadi bagian password, pastikan memang disengaja.")).toBeTruthy();
    expect(saveButton().disabled).toBe(false);
  });

  it("keeps the save button disabled until every rule passes", () => {
    render(<ResetPasswordForm />);

    type("kasir2026");
    expect(saveButton().disabled).toBe(true);

    type("Kasir#2026");
    expect(saveButton().disabled).toBe(false);
  });

  it("sends the email from the link with its plus sign intact", async () => {
    reset.mockResolvedValue({ status: "ok", message: "Password sudah diganti. Silakan masuk dengan password baru." });
    render(<ResetPasswordForm />);

    type("Kasir#2026");
    fireEvent.click(saveButton());

    expect(await screen.findByText("Password sudah diganti. Silakan masuk dengan password baru.")).toBeTruthy();
    expect(reset).toHaveBeenCalledWith({
      email: "andi+test@viriya.co.id",
      token: "tok123",
      password: "Kasir#2026",
      passwordConfirmation: "Kasir#2026",
    });
    expect(screen.getByRole("link", { name: "Ke halaman masuk" }).getAttribute("href")).toBe("/login");
  });

  it("switches to the invalid-link state when the server rejects the link", async () => {
    reset.mockResolvedValue({ status: "invalid_link", message: "Tautan ini sudah tidak berlaku. Minta tautan baru." });
    render(<ResetPasswordForm />);

    type("Kasir#2026");
    fireEvent.click(saveButton());

    expect(await screen.findByRole("link", { name: "Minta tautan baru" })).toBeTruthy();
    expect(screen.queryByLabelText("Password baru")).toBeNull();
  });

  it("keeps the form and shows the message on other errors", async () => {
    reset.mockResolvedValue({ status: "error", message: "Permintaan gagal. Coba lagi sebentar lagi." });
    render(<ResetPasswordForm />);

    type("Kasir#2026");
    fireEvent.click(saveButton());

    expect(await screen.findByText("Permintaan gagal. Coba lagi sebentar lagi.")).toBeTruthy();
    expect(screen.getByLabelText("Password baru")).toBeTruthy();
  });
});
