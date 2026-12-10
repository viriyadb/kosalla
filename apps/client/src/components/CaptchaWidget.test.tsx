import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, waitFor, act } from "@testing-library/react";
import CaptchaWidget from "./CaptchaWidget";

type Opts = { sitekey: string; callback: (t: string) => void; "expired-callback": () => void; "error-callback": () => void };

let opts: Opts | null;
const fake = {
  ready: vi.fn((cb: () => void) => cb()),
  // Id widget pertama di reCAPTCHA adalah 0 (falsy) — komponen harus tetap me-reset-nya.
  render: vi.fn((_el: HTMLElement, o: Opts) => {
    opts = o;
    return 0;
  }),
  reset: vi.fn(),
};

beforeEach(() => {
  opts = null;
  fake.ready.mockClear();
  fake.render.mockClear();
  fake.reset.mockClear();
  window.grecaptcha = fake;
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  delete window.grecaptcha;
});

describe("CaptchaWidget (Google reCAPTCHA v2)", () => {
  it("renders nothing and never loads Google without a site key", () => {
    vi.stubEnv("NEXT_PUBLIC_RECAPTCHA_SITE_KEY", "");
    const { container } = render(<CaptchaWidget onToken={vi.fn()} />);

    expect(container.innerHTML).toBe("");
    expect(fake.render).not.toHaveBeenCalled();
  });

  it("renders the checkbox with the site key and passes tokens up", async () => {
    vi.stubEnv("NEXT_PUBLIC_RECAPTCHA_SITE_KEY", "site-uji");
    const onToken = vi.fn();
    render(<CaptchaWidget onToken={onToken} />);

    await waitFor(() => expect(fake.render).toHaveBeenCalledTimes(1));
    expect(opts?.sitekey).toBe("site-uji");

    act(() => opts?.callback("tok-1"));
    expect(onToken).toHaveBeenLastCalledWith("tok-1");

    act(() => opts?.["expired-callback"]());
    expect(onToken).toHaveBeenLastCalledWith(null);

    act(() => opts?.["error-callback"]());
    expect(onToken).toHaveBeenLastCalledWith(null);
  });

  it("asks Google for a fresh token when resetKey changes (widget id 0 included)", async () => {
    vi.stubEnv("NEXT_PUBLIC_RECAPTCHA_SITE_KEY", "site-uji");
    const onToken = vi.fn();
    const { rerender } = render(<CaptchaWidget onToken={onToken} resetKey={0} />);
    await waitFor(() => expect(fake.render).toHaveBeenCalled());

    rerender(<CaptchaWidget onToken={onToken} resetKey={1} />);

    expect(fake.reset).toHaveBeenCalledWith(0);
    expect(onToken).toHaveBeenLastCalledWith(null);
  });

  it("loads the Indonesian Google script and shows a reload hint when it cannot load", async () => {
    vi.stubEnv("NEXT_PUBLIC_RECAPTCHA_SITE_KEY", "site-uji");
    delete window.grecaptcha;
    const onToken = vi.fn();
    render(<CaptchaWidget onToken={onToken} />);

    const script = document.head.querySelector<HTMLScriptElement>('script[src*="google.com/recaptcha/api.js"]');
    expect(script?.src).toContain("render=explicit");
    expect(script?.src).toContain("hl=id");
    act(() => script?.dispatchEvent(new Event("error")));

    expect(await screen.findByText("Captcha gagal dimuat. Muat ulang halaman.")).toBeTruthy();
    script?.remove();
  });
});
