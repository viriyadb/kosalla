"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useLinkStatus } from "next/link";

/** Alamat yang sedang dibuka lewat NavLink; null bila tidak ada perpindahan. */
let pendingPath: string | null = null;
const listeners = new Set<() => void>();

function setPendingPath(path: string | null) {
  if (path === pendingPath) return;
  pendingPath = path;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Halaman tujuan sejak menu diklik sampai halamannya tampil. */
export function usePendingPath(): string | null {
  return useSyncExternalStore(subscribe, () => pendingPath, () => null);
}

/** Dipasang di dalam `<Link>`: melaporkan tautan yang sedang dibuka ke bilah atas. */
export function LinkPending({ path }: { path: string }) {
  const { pending } = useLinkStatus();
  useEffect(() => {
    if (!pending) return;
    setPendingPath(path);
    return () => {
      // Klik lain bisa sudah menggantikannya.
      if (pendingPath === path) setPendingPath(null);
    };
  }, [pending, path]);
  return null;
}

/** Garis tipis di tepi bawah bilah atas (induknya harus berposisi) + teks untuk pembaca layar. */
export default function NavProgress() {
  const loading = usePendingPath() !== null;
  return (
    <>
      <span aria-hidden="true" className="k-nav" data-memuat-halaman={loading ? "" : undefined} />
      <span role="status" className="sr-only">
        {loading ? "Memuat halaman…" : ""}
      </span>
    </>
  );
}
