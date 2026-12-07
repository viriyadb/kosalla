"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Captcha klik (fitur 8 fase 2): kotak "Saya bukan robot" dari Cloudflare Turnstile.
 * Token diteruskan ke induk lewat onToken; server Laravel yang memverifikasinya.
 * Tanpa NEXT_PUBLIC_TURNSTILE_SITE_KEY komponen tidak merender apa-apa (server juga melewatkan pemeriksaan).
 */

type TurnstileApi = {
  render(el: HTMLElement, opts: Record<string, unknown>): string;
  reset(id?: string): void;
  remove(id?: string): void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

let loading: Promise<void> | null = null;

function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = SCRIPT_SRC;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => {
        loading = null;
        s.remove();
        reject(new Error("turnstile script failed"));
      };
      document.head.appendChild(s);
    });
  }
  return loading;
}

export function turnstileSiteKey(): string {
  return process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
}

type Props = {
  onToken: (token: string | null) => void;
  /** Naikkan angka ini untuk meminta token baru (token Turnstile hanya bisa dipakai sekali). */
  resetKey?: number;
};

export default function TurnstileWidget({ onToken, resetKey = 0 }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  const [failed, setFailed] = useState(false);
  const siteKey = turnstileSiteKey();

  useEffect(() => {
    onTokenRef.current = onToken;
  });

  useEffect(() => {
    if (!siteKey) return;
    let alive = true;
    loadScript()
      .then(() => {
        if (!alive || !box.current || !window.turnstile) return;
        widgetId.current = window.turnstile.render(box.current, {
          sitekey: siteKey,
          language: "id",
          theme: "light",
          callback: (token: string) => onTokenRef.current(token),
          "expired-callback": () => onTokenRef.current(null),
          "error-callback": () => onTokenRef.current(null),
        });
      })
      .catch(() => {
        if (!alive) return;
        setFailed(true);
        onTokenRef.current(null);
      });
    return () => {
      alive = false;
      if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current);
      widgetId.current = null;
    };
  }, [siteKey]);

  useEffect(() => {
    if (resetKey === 0 || !widgetId.current || !window.turnstile) return;
    window.turnstile.reset(widgetId.current);
    onTokenRef.current(null);
  }, [resetKey]);

  if (!siteKey) return null;
  if (failed) return <p className="text-sm text-red-600">Captcha gagal dimuat. Muat ulang halaman.</p>;
  return <div ref={box} className="min-h-[65px]" />;
}
