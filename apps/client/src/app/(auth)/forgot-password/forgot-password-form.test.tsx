import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import ForgotPasswordForm from "./forgot-password-form";
import { requestPasswordReset } from "@/lib/password-reset";

const captcha = vi.hoisted(() => ({ siteKey: "site-uji" }));

// Widget Google diganti tombol: klik = reCAPTCHA memberi token. data-reset mencatat permintaan token baru.
vi.mock("@/components/CaptchaWidget", () => ({
  default: ({ onToken, resetKey }: { onToken: (t: string | null) => void; resetKey?: number }) => (
    <button type="button" data-reset={resetKey ?? 0} onClick={() => onToken("tok-1")}>
      Saya bukan robot
    </button>
  ),
  captchaSiteKey: () => captcha.siteKey,
}));
vi.mock("@/lib/password-reset", () => ({ requestPasswordReset: vi.fn(), resetPassword: vi.fn() }));
vi.mock("@/components/ViriyaLogo", () => ({ ViriyaLogo: () => null }));
vi.mock("@/lib/fonts", () => ({ onest: { variable: "font-onest-var" } }));

const request = vi.mocked(requestPasswordReset);
const submit = () => screen.getByRole("button", { name: "Kirim tautan reset" }) as HTMLButtonElement;

function fill(email: string) {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: email } });
  fireEvent.click(screen.getByRole("button", { name: "Saya bukan robot" }));
  fireEvent.click(submit());
}

beforeEach(() => {
  request.mockReset();
  captcha.siteKey = "site-uji";
});
afterEach(() => cleanup());

describe("ForgotPasswordForm", () => {
  it("keeps the submit button disabled until the captcha gives a token", () => {
    render(<ForgotPasswordForm />);

    expect(submit().disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Saya bukan robot" }));
    expect(submit().disabled).toBe(false);
  });

  it("sends the trimmed email with the captcha token and shows the server message with a link back to login", async () => {
    request.mockResolvedValue({ ok: true, message: "Jika email itu terdaftar, tautan sudah kami kirim." });
    render(<ForgotPasswordForm />);

    fill("  hendra@mitraagro.co.id  ");

    expect(await screen.findByText("Jika email itu terdaftar, tautan sudah kami kirim.")).toBeTruthy();
    expect(request).toHaveBeenCalledWith("hendra@mitraagro.co.id", "tok-1");
    expect(screen.getByRole("link", { name: "Kembali ke halaman masuk" }).getAttribute("href")).toBe("/login");
  });

  it("does not call the API for an invalid email", async () => {
    render(<ForgotPasswordForm />);

    fill("bukan-email");

    expect(await screen.findByText("Email tidak valid")).toBeTruthy();
    expect(request).not.toHaveBeenCalled();
  });

  it("shows the server message, asks for a fresh captcha and disables the button again when the server refuses", async () => {
    request.mockResolvedValue({ ok: false, message: "Verifikasi captcha gagal. Muat ulang halaman lalu coba lagi." });
    render(<ForgotPasswordForm />);

    fill("hendra@mitraagro.co.id");

    expect(await screen.findByText("Verifikasi captcha gagal. Muat ulang halaman lalu coba lagi.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Saya bukan robot" }).getAttribute("data-reset")).toBe("1");
    expect(submit().disabled).toBe(true);
  });

  it("can be sent without a token when no site key is configured", async () => {
    captcha.siteKey = "";
    request.mockResolvedValue({ ok: true, message: "Terkirim." });
    render(<ForgotPasswordForm />);

    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "hendra@mitraagro.co.id" } });
    fireEvent.click(submit());

    expect(await screen.findByText("Terkirim.")).toBeTruthy();
    expect(request).toHaveBeenCalledWith("hendra@mitraagro.co.id", null);
  });
});
