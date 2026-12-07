"use client";

import AdminProjectsManager from "@/components/admin/AdminProjectsManager";

/** Data Proyek (fitur 12 fase 2): routing tiket lewat PM. */
export default function AdminProjectsPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold text-slate-900">Projects</h1>
      <AdminProjectsManager />
    </div>
  );
}
