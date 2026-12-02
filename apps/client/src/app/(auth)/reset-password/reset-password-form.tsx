"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { allPasswordChecksPass, passwordChecks } from "@/lib/password-rules";
import { resetPassword } from "@/lib/password-reset";
import { AuthAlert, AuthCard, buttonClass, inputClass } from "../auth-card";

const INVALID_LINK = "Tautan ini sudah tidak berlaku. Minta tautan baru.";

export default function ResetPasswordForm() {
  const search = useSearchParams();
  const token = search.get("token") ?? "";
  const email = search.get("email") ?? "";

  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [invalid, setInvalid] = useState(!token || !email ? INVALID_LINK : "");
  const [busy, setBusy] = useState(false);

  const checks = passwordChecks(password, confirmation);
  const ready = allPasswordChecksPass(checks);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setError("");
    setBusy(true);
    const res = await resetPassword({ email, token, password, passwordConfirmation: confirmation });
    setBusy(false);
    if (res.status === "ok") setDone(res.message);
    else if (res.status === "invalid_link") setInvalid(res.message);
    else setError(res.message);
  }

  if (invalid) {
    return (
      <AuthCard title="Tautan tidak berlaku">
        <AuthAlert tone="error">{invalid}</AuthAlert>
        <p className="text-center text-sm">
          <Link href="/forgot-password" className="text-blue-600 hover:text-blue-700 font-semibold">
            Minta tautan baru
          </Link>
        </p>
      </AuthCard>
    );
  }

  if (done) {
    return (
      <AuthCard title="Password sudah diganti">
        <AuthAlert tone="success">{done}</AuthAlert>
        <Link href="/login" className={`${buttonClass} block text-center`}>
          Ke halaman masuk
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Buat password baru" subtitle={`Untuk akun ${email}`}>
      {error && <AuthAlert tone="error">{error}</AuthAlert>}

      <form className="space-y-5" onSubmit={onSubmit}>
        <div className="space-y-2">
          <label htmlFor="rp-password" className="text-sm font-semibold text-slate-700">Password baru</label>
          <input
            id="rp-password"
            type="password"
            autoComplete="new-password"
            className={inputClass}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>

        <ul className="space-y-1 text-sm" aria-label="Syarat password">
          {checks.map((c) => (
            <li key={c.key} className={c.ok ? "text-green-700" : "text-slate-500"}>
              {c.ok ? "✓" : "○"} {c.label}
            </li>
          ))}
        </ul>

        <div className="space-y-2">
          <label htmlFor="rp-confirmation" className="text-sm font-semibold text-slate-700">Ulangi password</label>
          <input
            id="rp-confirmation"
            type="password"
            autoComplete="new-password"
            className={inputClass}
            value={confirmation}
            onChange={(e) => setConfirmation(e.target.value)}
          />
        </div>

        <button type="submit" className={buttonClass} disabled={!ready || busy}>
          {busy ? "Menyimpan..." : "Simpan password"}
        </button>
      </form>
    </AuthCard>
  );
}
