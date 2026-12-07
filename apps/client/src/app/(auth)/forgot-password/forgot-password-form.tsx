"use client";

import React, { useState } from "react";
import Link from "next/link";
import { z } from "zod";

import TurnstileWidget, { turnstileSiteKey } from "@/components/TurnstileWidget";
import { requestPasswordReset } from "@/lib/password-reset";
import { AuthAlert, AuthCard, buttonClass, inputClass } from "../auth-card";

const emailSchema = z.email("Email tidak valid");

export default function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const [error, setError] = useState("");
  const [sent, setSent] = useState("");
  const [busy, setBusy] = useState(false);
  const needCaptcha = turnstileSiteKey() !== "";

  // Token Turnstile hanya bisa dipakai sekali: setiap percobaan yang gagal minta token baru.
  function renewCaptcha() {
    setCaptchaToken(null);
    setCaptchaReset((n) => n + 1);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    const value = email.trim();
    if (!emailSchema.safeParse(value).success) {
      setError("Email tidak valid");
      return;
    }

    setBusy(true);
    const res = await requestPasswordReset(value, captchaToken);
    setBusy(false);
    if (res.ok) setSent(res.message);
    else {
      setError(res.message);
      renewCaptcha();
    }
  }

  const backLink = (
    <p className="text-center text-sm">
      <Link href="/login" className="text-blue-600 hover:text-blue-700 font-semibold">
        Kembali ke halaman masuk
      </Link>
    </p>
  );

  if (sent) {
    return (
      <AuthCard title="Cek email Anda">
        <AuthAlert tone="success">{sent}</AuthAlert>
        {backLink}
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Lupa password" subtitle="Masukkan email akun Anda. Kami kirim tautan untuk membuat password baru.">
      {error && <AuthAlert tone="error">{error}</AuthAlert>}

      <form className="space-y-5" onSubmit={onSubmit} noValidate>
        <div className="space-y-2">
          <label htmlFor="fp-email" className="text-sm font-semibold text-slate-700">Email</label>
          <input
            id="fp-email"
            type="email"
            className={inputClass}
            placeholder="nama@perusahaan.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <TurnstileWidget onToken={setCaptchaToken} resetKey={captchaReset} />

        <button type="submit" className={buttonClass} disabled={busy || (needCaptcha && !captchaToken)}>
          {busy ? "Memproses..." : "Kirim tautan reset"}
        </button>
      </form>

      {backLink}
    </AuthCard>
  );
}
