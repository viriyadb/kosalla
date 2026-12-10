"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";

import { allPasswordChecksPass, passwordChecks, edgeSpaceWarning } from "@/lib/password-rules";
import { resetPassword } from "@/lib/password-reset";
import { AuthAlert, AuthCard, buttonClass, inputClass } from "../auth-card";

const INVALID_LINK = "Tautan ini sudah tidak berlaku. Minta tautan baru.";

/** Kolom password dengan tombol mata untuk menampilkan / menyembunyikan isinya. */
function PasswordField({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  const [shown, setShown] = useState(false);
  const name = label.toLowerCase();
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="text-sm font-semibold text-slate-700">{label}</label>
      <div className="relative">
        <input
          id={id}
          type={shown ? "text" : "password"}
          autoComplete="new-password"
          className={`${inputClass} pr-11`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type="button"
          onClick={() => setShown((v) => !v)}
          aria-label={`${shown ? "Sembunyikan" : "Tampilkan"} ${name}`}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-500 hover:text-slate-700"
        >
          {shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
    </div>
  );
}

export default function ResetPasswordForm() {
  const search = useSearchParams();
  const token = search.get("token") ?? "";
  const email = search.get("email") ?? "";

  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  // Email tanpa "@" = tautan terpotong saat disalin.
  const [invalid, setInvalid] = useState(!token || !email.includes("@") ? INVALID_LINK : "");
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

  const spaceWarning = edgeSpaceWarning(password);

  return (
    <AuthCard title="Buat password baru" subtitle={`Untuk akun ${email}`}>
      {error && <AuthAlert tone="error">{error}</AuthAlert>}

      <form className="space-y-5" onSubmit={onSubmit}>
        <PasswordField id="rp-password" label="Password baru" value={password} onChange={setPassword} />
        {spaceWarning && (
          <p role="status" className="-mt-3 text-sm text-amber-700">
            {spaceWarning}
          </p>
        )}

        <ul className="space-y-1 text-sm" aria-label="Syarat password">
          {checks.map((c) => (
            <li key={c.key} className={c.ok ? "text-green-700" : "text-slate-500"}>
              {c.ok ? "✓" : "○"} {c.label}
            </li>
          ))}
        </ul>

        <PasswordField id="rp-confirmation" label="Ulangi password" value={confirmation} onChange={setConfirmation} />

        <button type="submit" className={buttonClass} disabled={!ready || busy}>
          {busy ? "Menyimpan..." : "Simpan password"}
        </button>
      </form>
    </AuthCard>
  );
}
