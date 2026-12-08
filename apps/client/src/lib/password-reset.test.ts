import { describe, it, expect, vi, beforeEach } from "vitest";
import { requestPasswordReset, resetPassword } from "./password-reset";

function mockFetch(data: unknown, ok = true, status = 200) {
  const fn = vi.fn().mockResolvedValue({ ok, status, json: async () => data });
  global.fetch = fn as unknown as typeof fetch;
  return fn;
}

const GENERIC = "Permintaan gagal. Coba lagi sebentar lagi.";

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("lib/password-reset requestPasswordReset", () => {
  it("POSTs the email to /auth/forgot-password and returns the server message", async () => {
    const fetchMock = mockFetch({ message: "Jika email itu terdaftar, ..." });

    const res = await requestPasswordReset("hendra@mitraagro.co.id");

    expect(res).toEqual({ ok: true, message: "Jika email itu terdaftar, ..." });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/auth\/forgot-password$/);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ email: "hendra@mitraagro.co.id" });
  });

  it("sends the captcha token as captcha_token when given", async () => {
    const fetchMock = mockFetch({ message: "ok" });

    await requestPasswordReset("hendra@mitraagro.co.id", "tok-1");

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ email: "hendra@mitraagro.co.id", captcha_token: "tok-1" });
  });

  it("returns the server message on 429", async () => {
    mockFetch({ message: "Terlalu banyak permintaan dari jaringan ini. Coba lagi dalam 12 menit." }, false, 429);
    expect(await requestPasswordReset("a@b.id")).toEqual({
      ok: false,
      message: "Terlalu banyak permintaan dari jaringan ini. Coba lagi dalam 12 menit.",
    });
  });

  it("returns the server message on 422", async () => {
    mockFetch({ message: "The email field must be a valid email address." }, false, 422);
    expect(await requestPasswordReset("x")).toEqual({ ok: false, message: "The email field must be a valid email address." });
  });

  it("returns the generic message on 500", async () => {
    mockFetch({ message: "Server Error" }, false, 500);
    expect(await requestPasswordReset("a@b.id")).toEqual({ ok: false, message: GENERIC });
  });

  it("returns the generic message when the network fails", async () => {
    global.fetch = vi.fn().mockRejectedValue(new TypeError("Failed to fetch")) as unknown as typeof fetch;
    expect(await requestPasswordReset("a@b.id")).toEqual({ ok: false, message: GENERIC });
  });
});

describe("lib/password-reset resetPassword", () => {
  const input = { email: "andi+test@viriya.co.id", token: "tok", password: "Kasir#2026", passwordConfirmation: "Kasir#2026" };

  it("POSTs snake_case body to /auth/reset-password and reports ok", async () => {
    const fetchMock = mockFetch({ message: "Password sudah diganti. Silakan masuk dengan password baru." });

    const res = await resetPassword(input);

    expect(res).toEqual({ status: "ok", message: "Password sudah diganti. Silakan masuk dengan password baru." });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/auth\/reset-password$/);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({
      email: "andi+test@viriya.co.id",
      token: "tok",
      password: "Kasir#2026",
      password_confirmation: "Kasir#2026",
    });
  });

  it("maps a token error to invalid_link with the server message", async () => {
    mockFetch({ message: "Tautan ini sudah tidak berlaku. Minta tautan baru.", errors: { token: ["Tautan ini sudah tidak berlaku. Minta tautan baru."] } }, false, 422);
    expect(await resetPassword(input)).toEqual({ status: "invalid_link", message: "Tautan ini sudah tidak berlaku. Minta tautan baru." });
  });

  it("maps an email error (link cut short) to invalid_link", async () => {
    mockFetch({ message: "The email field must be a valid email address.", errors: { email: ["The email field must be a valid email address."] } }, false, 422);
    expect(await resetPassword(input)).toEqual({ status: "invalid_link", message: "Tautan ini sudah tidak berlaku. Minta tautan baru." });
  });

  it("maps a password error to weak_password", async () => {
    mockFetch({ message: "The password field must contain at least one symbol.", errors: { password: ["..."] } }, false, 422);
    expect(await resetPassword(input)).toEqual({ status: "weak_password", message: "Password belum memenuhi syarat." });
  });

  it("maps 429 to error with the server message", async () => {
    mockFetch({ message: "Terlalu banyak permintaan dari jaringan ini. Coba lagi dalam 3 menit." }, false, 429);
    expect(await resetPassword(input)).toEqual({ status: "error", message: "Terlalu banyak permintaan dari jaringan ini. Coba lagi dalam 3 menit." });
  });

  it("maps anything else to the generic error", async () => {
    mockFetch({}, false, 500);
    expect(await resetPassword(input)).toEqual({ status: "error", message: GENERIC });
  });
});
