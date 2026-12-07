import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import LoginForm from "./login-form";
import { login } from "@/lib/auth";

const captcha = vi.hoisted(() => ({ siteKey: "site-uji" }));

// Widget Cloudflare diganti tombol: klik = Turnstile memberi token. data-reset mencatat permintaan token baru.
vi.mock("@/components/TurnstileWidget", () => ({
  default: ({ onToken, resetKey }: { onToken: (t: string | null) => void; resetKey?: number }) => (
    <button type="button" data-reset={resetKey ?? 0} onClick={() => onToken("tok-1")}>
      Saya bukan robot
    </button>
  ),
  turnstileSiteKey: () => captcha.siteKey,
}));
vi.mock("@/lib/auth", () => ({ login: vi.fn() }));
vi.mock("@/components/ViriyaLogo", () => ({ ViriyaLogo: () => null }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));

const loginMock = vi.mocked(login);
const submit = () => screen.getByRole("button", { name: "Masuk" }) as HTMLButtonElement;

function fillCredentials() {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "hendra@mitraagro.co.id" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "Kasir#2026" } });
}

beforeEach(() => {
  loginMock.mockReset();
  captcha.siteKey = "site-uji";
});
afterEach(() => cleanup());

describe("LoginForm captcha", () => {
  it("keeps Masuk disabled until the captcha gives a token", () => {
    render(<LoginForm />);

    expect(submit().disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Saya bukan robot" }));
    expect(submit().disabled).toBe(false);
  });

  it("no longer shows the typed captcha", () => {
    render(<LoginForm />);

    expect(screen.queryByLabelText("Captcha")).toBeNull();
    expect(screen.queryByRole("button", { name: "Refresh" })).toBeNull();
  });

  it("sends the captcha token with the credentials", async () => {
    loginMock.mockRejectedValue(new Error("Invalid credentials"));
    render(<LoginForm />);

    fillCredentials();
    fireEvent.click(screen.getByRole("button", { name: "Saya bukan robot" }));
    fireEvent.click(submit());

    await waitFor(() => expect(loginMock).toHaveBeenCalledWith("hendra@mitraagro.co.id", "Kasir#2026", "tok-1"));
  });

  it("shows the error, asks for a fresh captcha and disables Masuk again after a failed attempt", async () => {
    loginMock.mockRejectedValue(new Error("Verifikasi captcha gagal. Muat ulang halaman lalu coba lagi."));
    render(<LoginForm />);

    fillCredentials();
    fireEvent.click(screen.getByRole("button", { name: "Saya bukan robot" }));
    fireEvent.click(submit());

    expect(await screen.findByText("Verifikasi captcha gagal. Muat ulang halaman lalu coba lagi.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Saya bukan robot" }).getAttribute("data-reset")).toBe("1");
    expect(submit().disabled).toBe(true);
  });

  it("can log in without a token when no site key is configured", async () => {
    captcha.siteKey = "";
    loginMock.mockRejectedValue(new Error("Invalid credentials"));
    render(<LoginForm />);

    fillCredentials();
    fireEvent.click(submit());

    await waitFor(() => expect(loginMock).toHaveBeenCalledWith("hendra@mitraagro.co.id", "Kasir#2026", null));
  });
});
