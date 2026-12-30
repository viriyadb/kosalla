"use client";

import { useMemo } from "react";
import Link from "@/components/NavLink";
import { ArrowRight } from "lucide-react";
import { useAdminSearch } from "@/components/admin/AdminShell";
import { DashboardOverview } from "@/components/admin/DashboardOverview";
import TicketStatsPanel from "@/components/admin/TicketStatsPanel";

import ContractAttentionTile from "@/components/admin/ContractAttentionTile";
import TopTopicsCard from "@/components/ai-topics/TopTopicsCard";
import { PageHead } from "@/components/admin/ui";
import { externalModules, internalModules, type AdminModule } from "@/components/admin/admin-modules";

function ModuleCard({ module }: { module: AdminModule }) {
  const Icon = module.icon;
  return (
    <Link
      href={module.href}
      className="group relative flex flex-col rounded-2xl border border-[var(--k-line)] bg-white p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--k-petrol)] hover:shadow-[0_8px_30px_-12px_rgba(15,23,42,0.18)]"
    >
      <div className="mb-4 flex size-11 items-center justify-center rounded-lg bg-[var(--k-petrol-2)] text-[var(--k-petrol)]">
        <Icon className="size-5" />
      </div>
      <h3 className="text-[15px] font-bold text-[var(--k-ink)]">{module.title}</h3>
      <p className="mt-1 line-clamp-2 text-sm text-[var(--k-muted)]">{module.description}</p>
      <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--k-petrol)]">
        Buka
        <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
      </span>
    </Link>
  );
}

export default function AdminPage() {
  const { query } = useAdminSearch();

  const q = query.trim().toLowerCase();
  const matches = (m: AdminModule) =>
    !q || m.title.toLowerCase().includes(q) || m.description.toLowerCase().includes(q);

  const external = useMemo(() => externalModules.filter(matches), [q]);
  const internal = useMemo(() => internalModules.filter(matches), [q]);
  const empty = external.length === 0 && internal.length === 0;

  return (
    <div className="mx-auto max-w-6xl space-y-10">
      <PageHead title="Dasbor" subtitle="Keadaan tiket dan kontrak saat ini, serta pintasan ke semua data Admin." />

      {/* Pengingat kontrak (fitur 20 fase 2) */}
      <ContractAttentionTile />

      {/* Topik masalah terbanyak (G4 fitur 25): tersembunyi bila fitur mati / belum ada rekap. */}
      <TopTopicsCard href="/admin/ai-topics" />

      {/* Analitik tiket, dimuat ulang berkala */}
      <DashboardOverview />

      {/* Statistik tiket masuk/selesai + per produk (fitur 19 fase 2) */}
      <TicketStatsPanel />

      {/* Modul konfigurasi */}
      {external.length > 0 && (
        <section className="space-y-5">
          <h2 className="text-xl font-bold text-[var(--k-ink)]">Data customer</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {external.map((m) => (
              <ModuleCard key={m.href} module={m} />
            ))}
          </div>
        </section>
      )}

      {internal.length > 0 && (
        <section className="space-y-5">
          <h2 className="text-xl font-bold text-[var(--k-ink)]">Tim internal</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {internal.map((m) => (
              <ModuleCard key={m.href} module={m} />
            ))}
          </div>
        </section>
      )}

      {empty && (
        <div className="rounded-xl border border-dashed border-[var(--k-line)] bg-white py-16 text-center">
          <p className="text-sm text-[var(--k-muted)]">
            Tidak ada modul yang cocok dengan <span className="font-semibold text-[var(--k-ink)]">“{query}”</span>.
          </p>
        </div>
      )}
    </div>
  );
}
