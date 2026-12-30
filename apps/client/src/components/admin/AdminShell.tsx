"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import Link from "@/components/NavLink";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, Menu, PanelLeft, Search, X } from "lucide-react";
import type { User } from "@/types";
import { cn } from "@/lib/utils";
import { logout } from "@/lib/auth";
import { onest } from "@/lib/fonts";
import NavProgress, { usePendingPath } from "@/components/NavProgress";
import { ViriyaLogo } from "@/components/ViriyaLogo";
import { adminNav, titleFromPath } from "./admin-modules";

/* ---------- search shared between topbar (layout) and dashboard (page) ---------- */
type SearchState = { query: string; setQuery: (v: string) => void };
const SearchCtx = createContext<SearchState>({ query: "", setQuery: () => {} });
export const useAdminSearch = () => useContext(SearchCtx);

const COLLAPSE_KEY = "kosalla_admin_sidebar_collapsed";

/* ---------- helpers ---------- */
function getName(user?: User | null): string {
  const u = user as any;
  return u?.name || u?.full_name || u?.fullName || u?.email?.split("@")[0] || "Super Admin";
}

function getRoleLabel(user?: User | null): string {
  const u = user as any;
  const raw = u?.roles?.[0] ?? u?.role ?? null;
  const name = typeof raw === "string" ? raw : raw?.name ?? raw?.slug ?? null;
  if (!name) return "Viriya";
  return String(name)
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() ?? "").join("") || "SA";
}

export function AdminShell({ user, children }: { user: User | null; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  // restore + persist desktop collapse preference
  useEffect(() => {
    if (typeof window !== "undefined" && localStorage.getItem(COLLAPSE_KEY) === "1") {
      setCollapsed(true);
    }
  }, []);
  function toggleCollapsed() {
    setCollapsed((c) => {
      const next = !c;
      if (typeof window !== "undefined") localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
      return next;
    });
  }

  // Menu lebih panjang dari layar: geser sampai menu halaman ini terlihat, tanpa menggeser halamannya.
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !active) return;
    const a = active.getBoundingClientRect();
    const n = nav.getBoundingClientRect();
    if (a.top < n.top + 14 || a.bottom > n.bottom - 28) nav.scrollTop += a.top - n.top - (n.height - a.height) / 2;
  }, [pathname]);

  const title = useMemo(() => titleFromPath(pathname), [pathname]);
  const name = getName(user);
  const role = getRoleLabel(user);

  // Menu yang diklik langsung menyala, tidak menunggu halamannya tiba.
  const shownPath = usePendingPath() ?? pathname;
  const isActive = (href: string, at: string) =>
    href === "/admin" ? at === "/admin" : at === href || at.startsWith(href + "/");

  async function handleLogout() {
    await logout().catch(() => {});
    router.push("/login");
  }

  return (
    <SearchCtx.Provider value={{ query, setQuery }}>
      <div className={cn("portal-theme min-h-screen bg-[var(--k-paper)]", onest.variable, collapsed ? "lg:pl-[76px]" : "lg:pl-[260px]")}>
        {/* ---------------- Sidebar ---------------- */}
        <aside
          className={cn(
            "fixed inset-y-0 left-0 z-50 flex w-[260px] flex-col bg-[var(--k-petrol)] text-white",
            "transition-[transform,width] duration-300 lg:translate-x-0",
            collapsed && "lg:w-[76px]",
            mobileOpen ? "translate-x-0" : "-translate-x-full"
          )}
        >
          {/* brand */}
          <div className={cn("relative flex items-center justify-center border-b border-white/15 px-5 pt-6 pb-5", collapsed && "lg:px-3")}>
            <Link href="/admin" className="block min-w-0" onClick={() => setMobileOpen(false)}>
              {/* full brand */}
              <span className={cn("block text-center", collapsed && "lg:hidden")}>
                <span className="inline-block rounded-[10px] bg-white px-3 py-2 [&_img]:!h-9 [&_img]:!w-auto">
                  <ViriyaLogo size="md" />
                </span>
                <span className="mt-3 block text-xl font-extrabold tracking-tight text-white">Kosalla</span>
                <span className="mt-0.5 block text-[13px] font-semibold text-white/70">
                  Admin Console
                </span>
              </span>
              {/* compact mark (collapsed, desktop only) */}
              <span
                className={cn(
                  "mx-auto hidden size-9 items-center justify-center rounded-[10px] bg-white text-base font-extrabold text-[var(--k-petrol)]",
                  collapsed && "lg:flex"
                )}
              >
                K
              </span>
            </Link>
            <button
              className="absolute right-2 top-3 inline-flex size-11 items-center justify-center rounded-[10px] text-white/85 hover:bg-white/10 lg:hidden"
              onClick={() => setMobileOpen(false)}
              aria-label="Tutup menu"
            >
              <X className="size-5" />
            </button>
          </div>

          {/* nav */}
          <nav
            ref={navRef}
            aria-label="Menu admin"
            className="flex-1 overflow-y-auto px-3 py-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [mask-image:linear-gradient(to_bottom,transparent,#000_14px,#000_calc(100%-28px),transparent)]"
          >
            {adminNav.map((section) => (
              <div key={section.label} className="border-t border-white/15 py-3 first:border-t-0 first:pt-1">
                <p
                  className={cn(
                    "px-3 pb-1.5 text-[13px] font-semibold text-white/70",
                    collapsed && "lg:hidden"
                  )}
                >
                  {section.label}
                </p>
                <div className="space-y-0.5">
                  {section.items.map((item) => {
                    const active = isActive(item.href, shownPath);
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileOpen(false)}
                        title={collapsed ? item.label : undefined}
                        aria-current={isActive(item.href, pathname) ? "page" : undefined}
                        className={cn(
                          "flex min-h-11 items-center gap-3 rounded-[10px] px-3 py-2 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
                          collapsed && "lg:justify-center lg:px-0",
                          active
                            ? "bg-white font-semibold text-[var(--k-petrol)]"
                            : "font-medium text-white/85 hover:bg-white/10 hover:text-white"
                        )}
                      >
                        <Icon className="size-[18px] shrink-0" />
                        <span className={cn(collapsed && "lg:hidden")}>{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          {/* user footer */}
          <div className={cn("flex items-center gap-3 border-t border-white/15 px-4 py-4", collapsed && "lg:justify-center lg:px-0")}>
            <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-xs font-bold text-white">
              {initials(name)}
            </div>
            <div className={cn("min-w-0", collapsed && "lg:hidden")}>
              <p className="truncate text-sm font-semibold text-white">{name}</p>
              <p className="truncate text-[13px] text-white/70">{role}</p>
            </div>
          </div>
        </aside>

        {/* mobile overlay */}
        {mobileOpen && (
          <div
            className="fixed inset-0 z-40 bg-black/50 lg:hidden"
            onClick={() => setMobileOpen(false)}
            aria-hidden
          />
        )}

        {/* ---------------- Topbar ---------------- */}
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-[var(--k-line)] bg-white px-4 sm:px-6">
          {/* mobile: open drawer */}
          <button
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-[10px] text-[var(--k-muted)] hover:bg-[var(--k-petrol-2)] lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Buka menu"
          >
            <Menu className="size-5" />
          </button>
          {/* desktop: collapse/expand rail */}
          <button
            className="hidden size-11 shrink-0 items-center justify-center rounded-[10px] text-[var(--k-muted)] hover:bg-[var(--k-petrol-2)] lg:inline-flex"
            onClick={toggleCollapsed}
            aria-label={collapsed ? "Buka sidebar" : "Tutup sidebar"}
            title={collapsed ? "Buka sidebar" : "Tutup sidebar"}
          >
            <PanelLeft className="size-5" />
          </button>

          <div className="min-w-0">
            <p className="text-[13px] text-[var(--k-muted)]">Admin</p>
            <p data-testid="topbar-title" className="truncate text-lg font-bold leading-tight text-[var(--k-ink)]">{title}</p>
          </div>

          <div className="ml-auto flex items-center gap-3">
            <div className="relative hidden sm:block">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--k-muted)]" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari modul..."
                className="h-11 w-44 rounded-[10px] border border-[var(--k-line)] bg-white pl-9 pr-3 text-sm text-[var(--k-ink)] outline-none transition-colors placeholder:text-[var(--k-muted)] focus:border-[var(--k-petrol)] focus:ring-2 focus:ring-[var(--k-petrol)]/30 md:w-64"
              />
            </div>
            <button
              onClick={handleLogout}
              aria-label="Keluar"
              className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-[var(--k-line)] bg-white px-3 text-sm font-semibold text-[var(--k-ink)] transition-colors hover:bg-[var(--k-petrol-2)]"
            >
              <LogOut className="size-4" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
          <NavProgress />
        </header>

        {/* ---------------- Content ---------------- */}
        <main className="px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </SearchCtx.Provider>
  );
}
