import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, waitFor, act } from "@testing-library/react";
import TurnstileWidget from "./TurnstileWidget";

type Opts = { sitekey: string; language: string; callback: (t: string) => void; "expired-callback": () => void; "error-callback": () => void };

let opts: Opts | null;
const fake = {
  render: vi.fn((_el: HTMLElement, o: Opts) => {
    opts = o;
    return "w1";
  }),
  reset: vi.fn(),
  remove: vi.fn(),
};

beforeEach(() => {
  opts = null;
  fake.render.mockClear();
  fake.reset.mockClear();
  fake.remove.mockClear();
  window.turnstile = fake;
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  delete window.turnstile;
});

describe("TurnstileWidget", () => {
  it("renders nothing and never loads Cloudflare without a site key", () => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "");
    const { container } = render(<TurnstileWidget onToken={vi.fn()} />);

    expect(container.innerHTML).toBe("");
    expect(fake.render).not.toHaveBeenCalled();
  });

  it("renders the widget with the site key in Indonesian and passes tokens up", async () => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "site-uji");
    const onToken = vi.fn();
    render(<TurnstileWidget onToken={onToken} />);

    await waitFor(() => expect(fake.render).toHaveBeenCalledTimes(1));
    expect(opts?.sitekey).toBe("site-uji");
    expect(opts?.language).toBe("id");

    act(() => opts?.callback("tok-1"));
    expect(onToken).toHaveBeenLastCalledWith("tok-1");

    act(() => opts?.["expired-callback"]());
    expect(onToken).toHaveBeenLastCalledWith(null);

    act(() => opts?.["error-callback"]());
    expect(onToken).toHaveBeenLastCalledWith(null);
  });

  it("asks Cloudflare for a fresh token when resetKey changes", async () => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "site-uji");
    const onToken = vi.fn();
    const { rerender } = render(<TurnstileWidget onToken={onToken} resetKey={0} />);
    await waitFor(() => expect(fake.render).toHaveBeenCalled());

    rerender(<TurnstileWidget onToken={onToken} resetKey={1} />);

    expect(fake.reset).toHaveBeenCalledWith("w1");
    expect(onToken).toHaveBeenLastCalledWith(null);
  });

  it("removes the widget on unmount", async () => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "site-uji");
    const { unmount } = render(<TurnstileWidget onToken={vi.fn()} />);
    await waitFor(() => expect(fake.render).toHaveBeenCalled());

    unmount();

    expect(fake.remove).toHaveBeenCalledWith("w1");
  });

  it("shows a reload hint when the Cloudflare script cannot load", async () => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "site-uji");
    delete window.turnstile;
    const onToken = vi.fn();
    render(<TurnstileWidget onToken={onToken} />);

    const script = document.head.querySelector<HTMLScriptElement>('script[src*="challenges.cloudflare.com"]');
    expect(script).toBeTruthy();
    act(() => script?.dispatchEvent(new Event("error")));

    expect(await screen.findByText("Captcha gagal dimuat. Muat ulang halaman.")).toBeTruthy();
    script?.remove();
  });
});
