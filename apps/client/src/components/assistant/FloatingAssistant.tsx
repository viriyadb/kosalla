"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Maximize2, Minimize2, Sparkles, X } from "lucide-react";
import AssistantChat from "@/components/assistant/AssistantChat";
import { cn } from "@/lib/utils";
import { getAiCapabilities } from "@/lib/assistant";

export const STORAGE_KEY = "kosalla_assistant_conv";

/** Halaman Buat tiket punya kotak Asisten sendiri. */
const HIDDEN_ON = ["/portal/tickets/new"];

function readStored(): number | null {
  try {
    const v = Number(sessionStorage.getItem(STORAGE_KEY));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

function writeStored(id: number | null) {
  try {
    if (id) sessionStorage.setItem(STORAGE_KEY, String(id));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {}
}

/**
 * Floating chat Asisten AI di pojok kanan bawah portal customer (G4 fitur 23).
 * Tampil hanya bila Asisten nyala untuk organisasi customer. Percakapan bertahan
 * selama sesi browser (sessionStorage).
 */
export default function FloatingAssistant() {
  const pathname = usePathname();
  const router = useRouter();
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(false);
  const [wide, setWide] = useState(false);
  const [conversationId, setConversationId] = useState<number | null>(null);

  useEffect(() => {
    setConversationId(readStored());
    getAiCapabilities()
      .then((c) => setEnabled(Boolean(c.assistant)))
      .catch(() => setEnabled(false));
  }, []);

  if (!enabled || HIDDEN_ON.some((p) => pathname === p || pathname?.startsWith(p + "/"))) return null;

  function changeConversation(id: number | null) {
    setConversationId(id);
    writeStored(id);
  }

  return (
    <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-3">
      {open && (
        <div
          className={cn(
            "flex max-h-[calc(100vh-7rem)] max-w-[calc(100vw-2.5rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl transition-[width,height] duration-200",
            wide ? "h-[calc(100vh-7rem)] w-[760px]" : "h-[620px] w-[440px]"
          )}
        >
          <div className="flex items-center justify-between border-b border-slate-200 bg-teal-600 px-4 py-3 text-white">
            <span className="text-sm font-semibold">✦ Asisten AI</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label={wide ? "Kecilkan panel" : "Perbesar panel"}
                title={wide ? "Kecilkan panel" : "Perbesar panel"}
                onClick={() => setWide((w) => !w)}
                className="rounded p-1 hover:bg-teal-700"
              >
                {wide ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
              </button>
              <button type="button" aria-label="Tutup Asisten AI" onClick={() => setOpen(false)} className="rounded p-1 hover:bg-teal-700">
                <X className="size-4" />
              </button>
            </div>
          </div>
          <AssistantChat
            className="flex-1"
            conversationId={conversationId}
            onConversation={changeConversation}
            onOfferTicket={(c) => {
              // Percakapan ini pindah ke halaman Buat tiket (lalu jadi catatan tiket);
              // floating chat mulai dari awal supaya pesan baru tidak menempel ke tiket itu.
              setOpen(false);
              changeConversation(null);
              router.push(`/portal/tickets/new?percakapan=${c.id}`);
            }}
          />
        </div>
      )}
      <button
        type="button"
        aria-label={open ? "Tutup Asisten AI" : "Buka Asisten AI"}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex size-14 items-center justify-center rounded-full bg-teal-600 text-white shadow-lg hover:bg-teal-700"
      >
        {open ? <X className="size-6" /> : <Sparkles className="size-6" />}
      </button>
    </div>
  );
}
