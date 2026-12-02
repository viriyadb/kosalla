"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { z } from "zod";

import { generateCaptchaCode, renderCaptchaImage } from "@/lib/captcha";
import { requestPasswordReset } from "@/lib/password-reset";
import { AuthAlert, AuthCard, buttonClass, inputClass } from "../auth-card";

const emailSchema = z.email("Email tidak valid");

export default function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [captcha, setCaptcha] = useState("");
  const [captchaText, setCaptchaText] = useState("");
  const [captchaImage, setCaptchaImage] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState("");
  const [busy, setBusy] = useState(false);

  function regenCaptcha() {
    const code = generateCaptchaCode();
    setCaptchaText(code);
    setCaptchaImage(renderCaptchaImage(code));
    setCaptcha("");
  }

  // Captcha digambar di canvas, jadi baru bisa dibuat di browser setelah mount (sama seperti halaman masuk).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    regenCaptcha();
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    const value = email.trim();
    if (!emailSchema.safeParse(value).success) {
      setError("Email tidak valid");
      return;
    }
    if (captcha.trim() !== captchaText) {
      setError("Captcha salah, silakan coba lagi.");
      regenCaptcha();
      return;
    }

    setBusy(true);
    const res = await requestPasswordReset(value);
    setBusy(false);
    if (res.ok) setSent(res.message);
    else {
      setError(res.message);
      regenCaptcha();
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

        <div className="space-y-2">
          <label htmlFor="fp-captcha" className="text-sm font-semibold text-slate-700">Captcha</label>
          <div className="flex items-center gap-3">
            <input
              id="fp-captcha"
              className={`${inputClass} flex-1`}
              placeholder="Masukkan kode di samping"
              value={captcha}
              onChange={(e) => setCaptcha(e.target.value)}
            />
            <div className="flex flex-col items-center gap-2">
              <div className="px-2 py-1 rounded-md border bg-slate-900 text-white font-mono tracking-widest shadow-inner">
                {captchaImage ? (
                  <img src={captchaImage} alt="captcha" className="h-[50px] w-[160px] object-cover select-none" draggable={false} />
                ) : (
                  <span className="text-sm">------</span>
                )}
              </div>
              <button type="button" className="text-xs text-blue-600 hover:text-blue-700" onClick={regenCaptcha}>
                Refresh
              </button>
            </div>
          </div>
        </div>

        <button type="submit" className={buttonClass} disabled={busy}>
          {busy ? "Memproses..." : "Kirim tautan reset"}
        </button>
      </form>

      {backLink}
    </AuthCard>
  );
}
