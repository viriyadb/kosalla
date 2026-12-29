"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Maximize2, Minimize2, X } from "lucide-react";
import AssistantChat from "@/components/assistant/AssistantChat";
import SalaAvatar from "@/components/assistant/SalaAvatar";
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
 * Floating chat Sala, Asisten AI Kosalla, di pojok kanan bawah portal customer (G4 fitur 23).
 * Tampil hanya bila Asisten nyala untuk organisasi customer. Percakapan bertahan
 * selama sesi browser (sessionStorage).
 */
export default function FloatingAssistant() {
  const pathname = usePathname();
  const router = useRouter();
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(false);
  const [wide, setWide] = useState(false);
  const [busy, setBusy] = useState(false);
  // Pertanyaan yang ditulis di beranda; dikosongkan begitu diambil chat supaya tidak terkirim dua kali.
  const [question, setQuestion] = useState<string | null>(null);
  const [conversationId, setConversationId] = useState<number | null>(null);

  // Tombol "Tanya Sala" di halaman lain (mis. beranda) membuka panel ini.
  useEffect(() => {
    const open = (e: Event) => {
      setOpen(true);
      const q = (e as CustomEvent<{ question?: string } | null>).detail?.question;
      if (q) setQuestion(q);
    };
    window.addEventListener("kosalla:open-sala", open);
    return () => window.removeEventListener("kosalla:open-sala", open);
  }, []);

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
          <div className="flex items-center justify-between border-b border-slate-200 bg-gradient-to-r from-teal-800 to-teal-600 px-4 py-2.5 text-white">
            <span className="flex items-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-full bg-white/15">
                <SalaAvatar size={26} thinking={busy} />
              </span>
              <span className="leading-tight">
                <span className="block text-sm font-semibold">Sala</span>
                <span className="block text-[11px] text-teal-50/90">Asisten AI Kosalla</span>
              </span>
            </span>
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
              <button type="button" aria-label="Tutup panel" onClick={() => setOpen(false)} className="rounded p-1 hover:bg-teal-700">
                <X className="size-4" />
              </button>
            </div>
          </div>
          <AssistantChat
            className="flex-1"
            conversationId={conversationId}
            onConversation={changeConversation}
            onBusy={setBusy}
            question={question}
            onQuestionTaken={() => setQuestion(null)}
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
      {open ? (
        <button
          type="button"
          aria-label="Tutup Sala"
          onClick={() => setOpen(false)}
          className="inline-flex size-12 items-center justify-center rounded-full bg-teal-600 text-white shadow-lg hover:bg-teal-700"
        >
          <X className="size-5" />
        </button>
      ) : (
        <button
          type="button"
          aria-label="Tanya Sala"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-2.5 rounded-full border border-slate-200 bg-white py-1.5 pl-2 pr-5 text-sm font-bold text-slate-900 shadow-lg transition-transform hover:-translate-y-0.5 active:scale-95"
        >
          <SalaAvatar size={34} />
          Tanya Sala
        </button>
      )}
    </div>
  );
}
