"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { PageHead } from "@/components/admin/ui";

export default function AdminUserArticlesLayout({ children }: { children: React.ReactNode }) {
  // Halaman Peninjau artikel membawa h1 sendiri; kepala ini milik halaman Akses.
  if (usePathname()?.startsWith("/admin/user-articles/reviewers")) return <>{children}</>;

  return (
    <div className="space-y-6">
      <PageHead
        title="Artikel pengguna"
        subtitle="Artikel ditulis, ditinjau, lalu diterbitkan. Atur siapa di tim internal yang boleh melakukannya."
      />

      {/* Lencana: satu-satunya bagian di sini adalah Akses */}
      <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
        <span className="rounded-md bg-teal-600 px-4 py-2 text-sm font-semibold text-white">Akses</span>
      </div>

      {children}
    </div>
  );
}
