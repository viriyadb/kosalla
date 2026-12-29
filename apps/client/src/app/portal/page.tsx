"use client";

import CustomerHome from "@/components/portal/home/CustomerHome";
import StaffHome from "@/components/portal/home/StaffHome";
import { useClientSession } from "@/hooks/useClientSession";

/** Beranda /portal gaya "Lacak tiket" (redesign 2026-12-18): customer dan staf Viriya. */
export default function PortalHomePage() {
  const { loading, user } = useClientSession();
  if (loading) return <p className="text-sm text-[var(--k-muted)]">Memuat…</p>;
  return Number(user?.master_role_id) === 3 ? <CustomerHome /> : <StaffHome />;
}
