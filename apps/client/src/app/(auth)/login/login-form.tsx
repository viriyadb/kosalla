"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import React, { useState } from "react";

import { login } from "@/lib/auth";
import CaptchaWidget, { captchaSiteKey } from "@/components/CaptchaWidget";
import { ViriyaLogo } from "@/components/ViriyaLogo";
import { onest } from "@/lib/fonts";
import { loginNotice } from "@/lib/session-redirect";
import { cn } from "@/lib/utils";
import { AuthAlert, buttonClass, inputClass, linkClass } from "../auth-card";
import { LoginStory } from "../login-story";

const schema = z.object({
  email: z.email("Email tidak valid"),
  password: z.string().min(1, "Password harus diisi"),
});
type FormValues = z.infer<typeof schema>;

export default function LoginForm() {
  const search = useSearchParams();
  const next = search.get("next");

  // Dikeluarkan karena akun dinonaktifkan → pesan langsung tampil (revisi T15).
  const [error, setError] = useState(() => loginNotice(search.get("reason")) ?? "");
  // Captcha klik (fitur 8 fase 2): token reCAPTCHA dicek server, hanya bisa dipakai sekali.
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const needCaptcha = captchaSiteKey() !== "";

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = async (values: FormValues) => {
    try {
      setError("");

      // 1) Login ke backend Laravel
      const resp: any = await login(values.email, values.password, captchaToken);

      // 2) Ambil token dengan fallback (penting)
      const token =
        resp?.token ??
        resp?.access_token ??
        resp?.data?.token ??
        resp?.data?.access_token;

      if (!token) {
        console.log("LOGIN RESPONSE =", resp);
        throw new Error("Token tidak ditemukan dari response login.");
      }

      // 3) Simpan token ke cookie via Next route handler
      const sess = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ token }),
        cache: "no-store",
      });

      if (!sess.ok) {
        const msg = await sess.text().catch(() => "");
        throw new Error(`Gagal set session. status=${sess.status}. ${msg}`);
      }

      // 4) Role logic (pakai master_role)
      const masterRole = resp?.user?.master_role ?? resp?.master_role ?? null;
      const isSuperAdmin =
        masterRole === "superadmin" || masterRole === "super_admin";

      const safeNext =
        next && next.startsWith("/") && !next.startsWith("/login") ? next : null;

      if (isSuperAdmin) {
        window.location.href = "/admin";
        return;
      }

      window.location.href = safeNext ?? "/portal";
    } catch (e: any) {
      console.error("Г?O [LOGIN] error", e);
      setError(e?.message ?? "Login gagal");
      setCaptchaToken(null);
      setCaptchaReset((n) => n + 1);
    }
  };

  return (
    <div className={cn("portal-theme flex min-h-screen flex-col lg:flex-row", onest.variable)}>
      <LoginStory />

      <main className="flex flex-1 items-start justify-center px-5 py-8 sm:px-8 lg:items-center lg:p-14">
        <div className="w-full max-w-[380px]">
          <div className="flex flex-col items-center text-center">
            <span className="[&_img]:!h-14 [&_img]:!w-auto">
              <ViriyaLogo size="lg" />
            </span>
            <h1 className="mt-6 text-[32px] font-extrabold leading-[1.05] tracking-[-0.035em] lg:text-[40px]">Masuk</h1>
            <p className="mt-2.5 text-base text-[#5a6b6e]">Selamat datang</p>
          </div>

          {error && (
            <div className="mt-5">
              <AuthAlert tone="error">{error}</AuthAlert>
            </div>
          )}

          <form className="mt-6 flex flex-col gap-4" onSubmit={form.handleSubmit(onSubmit)}>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="login-email" className="text-sm font-semibold">Email</label>
              <input
                id="login-email"
                className={inputClass}
                placeholder="nama@perusahaan.co.id"
                type="email"
                {...form.register("email")}
              />
              {form.formState.errors.email && (
                <p className="text-[13px] text-red-700">{form.formState.errors.email.message}</p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="login-password" className="text-sm font-semibold">Kata sandi</label>
              <input
                id="login-password"
                className={inputClass}
                type="password"
                {...form.register("password")}
              />
              {form.formState.errors.password && (
                <p className="text-[13px] text-red-700">{form.formState.errors.password.message}</p>
              )}
            </div>

            <CaptchaWidget onToken={setCaptchaToken} resetKey={captchaReset} />

            <button
              className={buttonClass}
              disabled={form.formState.isSubmitting || (needCaptcha && !captchaToken)}
            >
              {form.formState.isSubmitting ? (
                <span className="flex items-center justify-center gap-2">
                  <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                    ></path>
                  </svg>
                  Memproses...
                </span>
              ) : (
                "Masuk"
              )}
            </button>

            <Link href="/forgot-password" className={cn(linkClass, "inline-flex min-h-[44px] items-center self-start text-sm")}>
              Lupa kata sandi?
            </Link>
          </form>
        </div>
      </main>
    </div>
  );
}
