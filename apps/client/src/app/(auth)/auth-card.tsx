import React from "react";
import { ViriyaLogo } from "@/components/ViriyaLogo";
import { onest } from "@/lib/fonts";
import { cn } from "@/lib/utils";

/**
 * Latar petrol dan kartu putih untuk halaman auth selain halaman masuk (lupa / atur ulang kata sandi).
 * Latar dipasang di elemen dalam: `.portal-theme` punya latar sendiri yang mengalahkan kelas Tailwind.
 */
export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className={cn("portal-theme", onest.variable)}>
      <div className="flex min-h-screen items-center justify-center bg-[#0e4a4f] p-4">
        <div className="w-full max-w-md space-y-6 rounded-2xl bg-white p-6 sm:p-8">
          <div className="flex justify-center">
            <ViriyaLogo size="md" />
          </div>
          <div className="space-y-2 text-center">
            <h2 className="text-2xl font-extrabold tracking-[-0.02em] text-[#17262a]">{title}</h2>
            {subtitle && <p className="break-words text-sm text-[#5a6b6e]">{subtitle}</p>}
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

export function AuthAlert({ tone, children }: { tone: "error" | "success"; children: React.ReactNode }) {
  const cls = tone === "error" ? "bg-red-50 border-red-200 text-red-800" : "bg-green-50 border-green-200 text-green-800";
  return <div className={`p-4 rounded-[10px] border text-sm font-semibold ${cls}`}>{children}</div>;
}

export const inputClass =
  "min-h-[46px] w-full rounded-[10px] border border-[#dbe3e3] bg-white px-3.5 py-3 text-[15px] text-[#17262a] placeholder:text-[#5a6b6e] focus:outline-none focus:border-[#0e4a4f] focus:ring-2 focus:ring-[#0e4a4f]";

export const buttonClass =
  "min-h-[48px] w-full rounded-[10px] bg-[#0e4a4f] px-[18px] py-[13px] text-[15px] font-bold text-white transition-colors hover:bg-[#0b3d41] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0e4a4f] disabled:cursor-not-allowed disabled:opacity-50";

export const linkClass =
  "rounded-sm font-semibold text-[#0e4a4f] hover:text-[#093236] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0e4a4f]";
