"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, Loader2 } from "lucide-react";
import { INBOX_CHANGED, POLL_MS, getInbox, getUnreadCount, markAllRead, markRead, whenLabel, type InboxFilter, type InboxItem } from "@/lib/inbox";
import { cn } from "@/lib/utils";

/**
 * Lonceng notifikasi di topbar portal (fitur 16). Jumlah belum dibaca diambil
 * ulang tiap 30 detik dan saat panel dibuka; klik item → dibaca + buka tiket.
 */
export default function NotificationBell() {
  const router = useRouter();
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<InboxFilter>("all");
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const wrap = useRef<HTMLDivElement>(null);

  const refreshCount = useCallback(() => {
    getUnreadCount().then(setUnread).catch(() => {});
  }, []);

  useEffect(() => {
    refreshCount();
    const t = setInterval(refreshCount, POLL_MS);
    // Tiket yang dibuka menandai lonceng terbaca (revisi T14): segarkan angka segera.
    window.addEventListener(INBOX_CHANGED, refreshCount);
    return () => {
      clearInterval(t);
      window.removeEventListener(INBOX_CHANGED, refreshCount);
    };
  }, [refreshCount]);

  const load = useCallback((filter: InboxFilter) => {
    setItems(null);
    getInbox(filter)
      .then((r) => {
        setItems(r.items);
        setUnread(r.unread);
      })
      .catch(() => setItems([]));
  }, []);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next) load(tab);
  }

  function switchTab(next: InboxFilter) {
    setTab(next);
    load(next);
  }

  async function openItem(item: InboxItem) {
    if (!item.read_at) {
      setUnread(await markRead(item.id).catch(() => unread));
    }
    setOpen(false);
    // Revisi B6: lonceng antrean PM membuka halaman Distribusi Tiket.
    if (item.kind === "pm_reminder" || item.kind === "pm_queued") router.push("/portal/distribution");
    else if (item.ticket_id) router.push(`/portal/tickets/${item.ticket_id}`);
  }

  async function readAll() {
    await markAllRead();
    setUnread(0);
    setItems((list) => (tab === "unread" ? [] : (list ?? []).map((i) => ({ ...i, read_at: i.read_at ?? new Date().toISOString() }))));
  }

  const label = unread > 0 ? `Notifikasi, ${unread} belum dibaca` : "Notifikasi, tidak ada yang belum dibaca";

  return (
    <div ref={wrap} className="relative">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={toggle}
        className="relative rounded-md p-2 text-slate-600 hover:bg-slate-100"
      >
        <Bell className="size-5" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full bg-rose-600 px-1 text-center text-[10px] font-bold leading-[18px] text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full z-40 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <span className="text-sm font-bold text-slate-900">Notifikasi</span>
            <button type="button" onClick={readAll} disabled={unread === 0} className="text-xs font-semibold text-teal-700 hover:underline disabled:text-slate-300 disabled:no-underline">
              Tandai semua dibaca
            </button>
          </div>
          <div role="tablist" className="flex gap-1 border-b border-slate-100 px-3 pt-2">
            {(["all", "unread"] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => switchTab(t)}
                className={cn("border-b-2 px-2 pb-2 text-xs font-semibold", tab === t ? "border-teal-500 text-teal-700" : "border-transparent text-slate-500 hover:text-slate-700")}
              >
                {t === "all" ? "Semua" : `Belum dibaca (${unread})`}
              </button>
            ))}
          </div>
          <div className="max-h-96 overflow-y-auto">
            {items === null ? (
              <Loader2 className="m-4 size-4 animate-spin text-slate-400" />
            ) : items.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-slate-500">
                {tab === "unread" ? "Tidak ada notifikasi yang belum dibaca." : "Belum ada notifikasi."}
              </p>
            ) : (
              <ul>
                {items.map((i) => (
                  <li key={i.id}>
                    <button
                      type="button"
                      onClick={() => openItem(i)}
                      className={cn("flex w-full gap-2 px-4 py-3 text-left hover:bg-slate-50", !i.read_at && "bg-teal-50/40")}
                    >
                      <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", i.read_at ? "bg-transparent" : "bg-teal-500")} aria-hidden />
                      <span className="min-w-0">
                        <span className={cn("block text-sm", i.read_at ? "text-slate-700" : "font-semibold text-slate-900")}>{i.title}</span>
                        <span className="block truncate text-xs text-slate-500">{i.message}</span>
                        <span className="block text-xs text-slate-400">{whenLabel(i.created_at)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
