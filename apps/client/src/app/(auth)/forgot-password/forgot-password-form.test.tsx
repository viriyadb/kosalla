import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import ForgotPasswordForm from "./forgot-password-form";
import { requestPasswordReset } from "@/lib/password-reset";

vi.mock("@/lib/captcha", () => ({ generateCaptchaCode: () => "Ab3def", renderCaptchaImage: () => "" }));
vi.mock("@/lib/password-reset", () => ({ requestPasswordReset: vi.fn(), resetPassword: vi.fn() }));
vi.mock("@/components/ViriyaLogo", () => ({ ViriyaLogo: () => null }));

const request = vi.mocked(requestPasswordReset);

function fill(email: string, captcha: string) {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("Captcha"), { target: { value: captcha } });
  fireEvent.click(screen.getByRole("button", { name: "Kirim tautan reset" }));
}

beforeEach(() => request.mockReset());
afterEach(() => cleanup());

describe("ForgotPasswordForm", () => {
  it("does not call the API when the captcha is wrong", async () => {
    render(<ForgotPasswordForm />);

    fill("hendra@mitraagro.co.id", "salah");

    expect(await screen.findByText("Captcha salah, silakan coba lagi.")).toBeTruthy();
    expect(request).not.toHaveBeenCalled();
  });

  it("sends the trimmed email and shows the server message with a link back to login", async () => {
    request.mockResolvedValue({ ok: true, message: "Jika email itu terdaftar, tautan sudah kami kirim." });
    render(<ForgotPasswordForm />);

    fill("  hendra@mitraagro.co.id  ", "Ab3def");

    expect(await screen.findByText("Jika email itu terdaftar, tautan sudah kami kirim.")).toBeTruthy();
    expect(request).toHaveBeenCalledWith("hendra@mitraagro.co.id");
    expect(screen.getByRole("link", { name: "Kembali ke halaman masuk" }).getAttribute("href")).toBe("/login");
  });

  it("keeps the form and shows the message when the server refuses", async () => {
    request.mockResolvedValue({ ok: false, message: "Terlalu banyak permintaan dari jaringan ini. Coba lagi dalam 12 menit." });
    render(<ForgotPasswordForm />);

    fill("hendra@mitraagro.co.id", "Ab3def");

    expect(await screen.findByText("Terlalu banyak permintaan dari jaringan ini. Coba lagi dalam 12 menit.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Kirim tautan reset" })).toBeTruthy();
  });
});
