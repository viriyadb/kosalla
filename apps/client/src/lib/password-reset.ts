import { API_BASE } from "@/lib/auth";

/** Lupa password (fitur 14 fase 2): panggilan ke dua rute publik Laravel. */

const GENERIC_ERROR = "Permintaan gagal. Coba lagi sebentar lagi.";
const INVALID_LINK = "Tautan ini sudah tidak berlaku. Minta tautan baru.";

type ApiBody = { message?: string; errors?: Record<string, string[]> } | null;

async function post(path: string, body: unknown): Promise<{ status: number; data: ApiBody } | null> {
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    const data = (await res.json().catch(() => null)) as ApiBody;
    return { status: res.status, data };
  } catch {
    return null;
  }
}

export async function requestPasswordReset(email: string, captchaToken?: string | null): Promise<{ ok: boolean; message: string }> {
  const res = await post("/auth/forgot-password", { email, ...(captchaToken ? { captcha_token: captchaToken } : {}) });
  if (!res) return { ok: false, message: GENERIC_ERROR };

  const message = res.data?.message;
  if (res.status === 200 && message) return { ok: true, message };
  if ((res.status === 429 || res.status === 422) && message) return { ok: false, message };
  return { ok: false, message: GENERIC_ERROR };
}

export type ResetResult = { status: "ok" | "invalid_link" | "weak_password" | "error"; message: string };

export async function resetPassword(input: {
  email: string;
  token: string;
  password: string;
  passwordConfirmation: string;
}): Promise<ResetResult> {
  const res = await post("/auth/reset-password", {
    email: input.email,
    token: input.token,
    password: input.password,
    password_confirmation: input.passwordConfirmation,
  });
  if (!res) return { status: "error", message: GENERIC_ERROR };

  const message = res.data?.message;
  if (res.status === 200 && message) return { status: "ok", message };
  if (res.status === 422 && res.data?.errors?.token) return { status: "invalid_link", message: res.data.errors.token[0] ?? message ?? "" };
  // Email di tautan rusak (mis. terpotong saat disalin): perlakukan sebagai tautan tidak berlaku.
  if (res.status === 422 && res.data?.errors?.email) return { status: "invalid_link", message: INVALID_LINK };
  if (res.status === 422 && res.data?.errors?.password) return { status: "weak_password", message: "Password belum memenuhi syarat." };
  if (res.status === 429 && message) return { status: "error", message };
  return { status: "error", message: GENERIC_ERROR };
}
