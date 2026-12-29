import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import LoginForm from "./login-form";
import { login } from "@/lib/auth";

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
vi.mock("@/lib/auth", () => ({ login: vi.fn() }));
vi.mock("@/components/ViriyaLogo", () => ({ ViriyaLogo: () => <img alt="Viriya Logo" /> }));
vi.mock("@/lib/fonts", () => ({ onest: { variable: "font-onest-var" } }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));

const loginMock = vi.mocked(login);
const submit = () => screen.getByRole("button", { name: "Masuk" }) as HTMLButtonElement;

function fillCredentials() {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "hendra@mitraagro.co.id" } });
  fireEvent.change(screen.getByLabelText("Kata sandi"), { target: { value: "Kasir#2026" } });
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

describe("LoginForm gaya baru", () => {
  it("menampilkan Email, Kata sandi, Masuk, dan tautan lupa kata sandi", () => {
    render(<LoginForm />);

    expect(screen.getByRole("heading", { level: 1, name: "Masuk" })).toBeTruthy();
    expect(screen.getByLabelText("Email").getAttribute("type")).toBe("email");
    expect(screen.getByLabelText("Kata sandi").getAttribute("type")).toBe("password");
    expect(submit()).toBeTruthy();
    expect(screen.getByRole("link", { name: "Lupa kata sandi?" }).getAttribute("href")).toBe("/forgot-password");
  });

  it("merender cerita tiket di dalam tema portal", () => {
    const { container } = render(<LoginForm />);

    expect(screen.getByRole("img", { name: /^Cerita tiket:/ })).toBeTruthy();
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("portal-theme");
    expect(root.className).toContain("font-onest-var");
  });

  it("tetap menampilkan pesan validasi dan tidak memanggil login saat isian kosong", async () => {
    render(<LoginForm />);

    fireEvent.click(screen.getByRole("button", { name: "Saya bukan robot" }));
    fireEvent.click(submit());

    expect(await screen.findByText("Email tidak valid")).toBeTruthy();
    expect(screen.getByText("Password harus diisi")).toBeTruthy();
    expect(loginMock).not.toHaveBeenCalled();
  });

  it("logo di atas judul Masuk, rata tengah, dengan sambutan", () => {
    render(<LoginForm />);

    const logo = screen.getAllByAltText("Viriya Logo");
    expect(logo).toHaveLength(1);
    const h1 = screen.getByRole("heading", { level: 1, name: "Masuk" });
    expect(logo[0].compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect((h1.parentElement as HTMLElement).className).toContain("text-center");
    expect(screen.getByText("Selamat datang")).toBeTruthy();
    expect(screen.queryByText(/didaftarkan admin/)).toBeNull();
    expect(screen.getByText("PT Viriya Teknologi Data")).toBeTruthy();
  });
});
