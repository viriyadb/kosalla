"use client";

import { FolderKanban } from "lucide-react";
import { PageHead } from "@/components/admin/ui";
import AdminProjectsManager from "@/components/admin/AdminProjectsManager";

/** Data Proyek (fitur 12 fase 2): routing tiket lewat PM. */
export default function AdminProjectsPage() {
  return (
    <div className="space-y-6">
      <PageHead
        icon={<FolderKanban className="size-5" />}
        title="Projects"
        subtitle="Proyek dengan PM: tiketnya masuk ke Distribusi Tiket PM. Tanpa PM: divisi dari produk."
      />
      <AdminProjectsManager />
    </div>
  );
}
