import AdminLayoutClient from "./AdminLayoutClient";

// Halaman Admin dirender per permintaan seperti portal. Bila statis, tiap klik menu yang tidak dimuat
// duluan (NavLink) menjadi dua permintaan beruntun di Next 16.0.10, dan sesinya dicek dua kali.
export const dynamic = "force-dynamic";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminLayoutClient>{children}</AdminLayoutClient>;
}
