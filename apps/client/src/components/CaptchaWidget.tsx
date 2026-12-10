"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Captcha klik (fitur 8 fase 2): kotak centang "Saya bukan robot" dari Google reCAPTCHA v2,
 * sama seperti di ITAM. Token diteruskan ke induk lewat onToken; server Laravel yang memverifikasinya.
 * Tanpa NEXT_PUBLIC_RECAPTCHA_SITE_KEY komponen tidak merender apa-apa (server juga melewatkan pemeriksaan).
 */

type RecaptchaApi = {
  ready(cb: () => void): void;
  render(el: HTMLElement, opts: Record<string, unknown>): number;
  reset(id?: number): void;
};

declare global {
  interface Window {
    grecaptcha?: RecaptchaApi;
  }
}

const SCRIPT_SRC = "https://www.google.com/recaptcha/api.js?render=explicit&hl=id";

let loading: Promise<void> | null = null;

function loadScript(): Promise<void> {
  if (window.grecaptcha) return Promise.resolve();
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = SCRIPT_SRC;
      s.async = true;
      s.defer = true;
      s.onload = () => resolve();
      s.onerror = () => {
        loading = null;
        s.remove();
        reject(new Error("recaptcha script failed"));
      };
      document.head.appendChild(s);
    });
  }
  return loading;
}

export function captchaSiteKey(): string {
  return process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY ?? "";
}

type Props = {
  onToken: (token: string | null) => void;
  /** Naikkan angka ini untuk meminta token baru (token reCAPTCHA hanya bisa dipakai sekali). */
  resetKey?: number;
};

export default function CaptchaWidget({ onToken, resetKey = 0 }: Props) {
  const box = useRef<HTMLDivElement>(null);
  // Id widget reCAPTCHA bisa 0, jadi "belum ada" ditandai null.
  const widgetId = useRef<number | null>(null);
  const onTokenRef = useRef(onToken);
  const [failed, setFailed] = useState(false);
  const siteKey = captchaSiteKey();

  useEffect(() => {
    onTokenRef.current = onToken;
  });

  useEffect(() => {
    if (!siteKey) return;
    let alive = true;
    const el = box.current;
    loadScript()
      .then(() => {
        window.grecaptcha?.ready(() => {
          if (!alive || !el || !window.grecaptcha || widgetId.current !== null) return;
          widgetId.current = window.grecaptcha.render(el, {
            sitekey: siteKey,
            theme: "light",
            callback: (token: string) => onTokenRef.current(token),
            "expired-callback": () => onTokenRef.current(null),
            "error-callback": () => onTokenRef.current(null),
          });
        });
      })
      .catch(() => {
        if (!alive) return;
        setFailed(true);
        onTokenRef.current(null);
      });
    return () => {
      alive = false;
      // reCAPTCHA tidak punya remove(): kosongkan kotaknya supaya bisa dirender ulang.
      if (el) el.innerHTML = "";
      widgetId.current = null;
    };
  }, [siteKey]);

  useEffect(() => {
    if (resetKey === 0 || widgetId.current === null || !window.grecaptcha) return;
    window.grecaptcha.reset(widgetId.current);
    onTokenRef.current(null);
  }, [resetKey]);

  if (!siteKey) return null;
  if (failed) return <p className="text-sm text-red-600">Captcha gagal dimuat. Muat ulang halaman.</p>;
  return <div ref={box} className="min-h-[78px]" />;
}
