import {
  LayoutDashboard,
  Users,
  Building2,
  MapPin,
  Package,
  Boxes,
  FileText,
  Megaphone,
  Newspaper,
  Wrench,
  UsersRound,
  IdCard,
  GitBranch,
  FolderKanban,
  Timer,
  ScrollText,
  Sparkles,
  FileStack,
  MessagesSquare,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";

export type AdminModule = {
  title: string;
  description: string;
  href: string;
  icon: LucideIcon;
  /** small note rendered under the title, e.g. a workflow hint */
  note?: string;
};

/** Data customer: entitas yang terhubung dengan customer */
export const externalModules: AdminModule[] = [
  { title: "Pengguna", description: "Akun staf Viriya dan customer", href: "/admin/users", icon: Users },
  { title: "Organisasi", description: "Tambah dan kelola organisasi customer", href: "/admin/organizations", icon: Building2 },
  { title: "Cabang", description: "Kelola cabang tiap organisasi", href: "/admin/branches", icon: GitBranch },
  { title: "Lokasi", description: "Kelola lokasi operasional", href: "/admin/locations", icon: MapPin },
  { title: "Produk organisasi", description: "Produk yang dipakai tiap organisasi", href: "/admin/product-types", icon: Package },
  { title: "Katalog produk", description: "Daftar produk untuk semua organisasi", href: "/admin/master-products", icon: Boxes },
  { title: "Kontrak", description: "Kelola kontrak dan perjanjian", href: "/admin/contracts", icon: FileText },
  { title: "Pengumuman", description: "Pengumuman untuk pengguna per produk", href: "/admin/announcements", icon: Megaphone },
  {
    title: "Artikel pengguna",
    description: "Atur siapa yang boleh menulis, meninjau, dan menerbitkan artikel",
    href: "/admin/user-articles",
    icon: Newspaper,
  },
];

/** Tim internal: struktur tim, engineer, dan proyek */
export const internalModules: AdminModule[] = [
  { title: "Engineer", description: "Profil engineer: jabatan, tingkat, dan telepon", href: "/admin/engineers", icon: Wrench },
  { title: "Grup tim", description: "Buat dan kelola grup tim", href: "/admin/team-groups", icon: UsersRound },
  { title: "Anggota tim", description: "Kelola anggota dan peran di tim", href: "/admin/team-members", icon: IdCard },
  { title: "Tim organisasi", description: "Atur tim yang menangani tiap organisasi", href: "/admin/organization-teams", icon: Building2 },
  { title: "Proyek", description: "Proyek customer, PM, dan divisi yang terlibat", href: "/admin/projects", icon: FolderKanban },
  { title: "Penilaian SLA", description: "SLA Viriya dan customer per organisasi, serta target SLA", href: "/admin/sla", icon: Timer },
];

export type NavItem = { label: string; href: string; icon: LucideIcon };
export type NavSection = { label: string; items: NavItem[] };

const allModules = [...externalModules, ...internalModules];

/** Menu dari daftar modul di atas, supaya nama dan ikonnya tidak ditulis dua kali. */
const nav = (slug: string): NavItem => {
  const m = allModules.find((x) => x.href === `/admin/${slug}`)!;
  return { label: m.title, href: m.href, icon: m.icon };
};

/** Menu samping, dikelompokkan menurut pekerjaan. */
export const adminNav: NavSection[] = [
  { label: "Ringkasan", items: [{ label: "Dasbor", href: "/admin", icon: LayoutDashboard }, nav("sla")] },
  {
    label: "Data utama",
    items: ["organizations", "branches", "locations", "users", "contracts", "master-products", "product-types"].map(nav),
  },
  { label: "Tim", items: ["engineers", "team-groups", "team-members", "organization-teams", "projects"].map(nav) },
  {
    label: "Asisten AI",
    items: [
      { label: "Pengaturan AI", href: "/admin/ai", icon: Sparkles },
      { label: "Dokumen AI", href: "/admin/ai-documents", icon: FileStack },
      { label: "Percakapan Asisten", href: "/admin/assistant-conversations", icon: MessagesSquare },
      { label: "Topik masalah", href: "/admin/ai-topics", icon: TrendingUp },
    ],
  },
  {
    label: "Lainnya",
    items: [nav("announcements"), nav("user-articles"), { label: "Log error", href: "/admin/error-logs", icon: ScrollText }],
  },
];

/** Map pathname → judul yang ditampilkan di topbar */
export const adminTitles: Record<string, string> = {
  "/admin": "Dasbor",
  "/admin/users": "Pengguna",
  "/admin/organizations": "Organisasi",
  "/admin/branches": "Cabang",
  "/admin/locations": "Lokasi",
  "/admin/product-types": "Produk organisasi",
  "/admin/master-products": "Katalog produk",
  "/admin/contracts": "Kontrak",
  "/admin/announcements": "Pengumuman",
  "/admin/user-articles": "Artikel pengguna",
  "/admin/engineers": "Engineer",
  "/admin/team-groups": "Grup tim",
  "/admin/error-logs": "Log error",
  "/admin/ai": "Pengaturan AI",
  "/admin/ai-documents": "Dokumen AI",
  "/admin/assistant-conversations": "Percakapan Asisten",
  "/admin/ai-topics": "Topik masalah",
  "/admin/team-members": "Anggota tim",
  "/admin/organization-teams": "Tim organisasi",
  "/admin/projects": "Proyek",
  "/admin/sla": "Penilaian SLA",
};

/** Cari judul terbaik berdasarkan prefix terpanjang yang cocok */
export function titleFromPath(pathname: string): string {
  let best = "";
  for (const key of Object.keys(adminTitles)) {
    if ((pathname === key || pathname.startsWith(key + "/")) && key.length > best.length) {
      best = key;
    }
  }
  return best ? adminTitles[best] : "Admin";
}
