"use client";

import { useEffect, useRef, useState } from "react";
import SalaAvatar from "@/components/assistant/SalaAvatar";
import AssistantChat from "@/components/assistant/AssistantChat";
import { getTicketDraft, resolveConversation, type ConvRow, type TicketDraft } from "@/lib/assistant";

type Props = {
  /** Dari `?percakapan=` (tombol "Buat tiket" di floating chat). */
  initialConversationId?: number | null;
  /** Langsung minta draf dan buka formulir (datang dari floating chat). */
  autoDraft?: boolean;
  /** Buka formulir; `draftFailed` = draf otomatis gagal dibuat. */
  onUseForm(draft: TicketDraft | null, conversationId: number | null, draftFailed: boolean): void;
  onSolved(): void;
};

/**
 * Kotak Asisten di atas halaman Buat tiket (G4 fitur 23). Formulir baru dibuka lewat
 * "Belum terjawab, lanjut buat tiket" (terisi dari percakapan) atau "Langsung buat
 * tiket". "Masalah selesai" = tidak ada tiket.
 */
export default function CreateTicketAssistant({ initialConversationId = null, autoDraft = false, onUseForm, onSolved }: Props) {
  const [conversationId, setConversationId] = useState<number | null>(initialConversationId);
  const [conv, setConv] = useState<ConvRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [answering, setAnswering] = useState(false);
  const autoStarted = useRef(false);

  async function continueToForm(id: number | null) {
    if (!id) return onUseForm(null, null, false);
    setBusy(true);
    try {
      onUseForm(await getTicketDraft(id), id, false);
    } catch {
      onUseForm(null, id, true);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (autoDraft && initialConversationId && !autoStarted.current) {
      autoStarted.current = true;
      void continueToForm(initialConversationId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoDraft, initialConversationId]);

  async function solved() {
    if (conversationId) {
      try {
        await resolveConversation(conversationId);
      } catch {}
    }
    onSolved();
  }

  const answered = conv?.messages.some((m) => m.role === "assistant") ?? false;

  return (
    <div className="overflow-hidden rounded-[18px] border-[1.5px] border-[var(--k-petrol)] bg-white">
      <div className="flex flex-wrap items-center gap-3 border-b border-[var(--k-line)] bg-[var(--k-petrol-2)] px-5 py-4">
        <SalaAvatar size={30} thinking={busy || answering} />
        <div className="min-w-0 flex-1 basis-56">
          <p className="text-base font-bold text-[var(--k-ink)]">Tanya Sala dulu</p>
          <p className="text-[13.5px] text-[var(--k-muted)]">Mungkin jawabannya sudah ada, tanpa perlu menunggu tiket.</p>
        </div>
        <button
          type="button"
          onClick={() => onUseForm(null, conversationId, false)}
          className="inline-flex min-h-11 items-center justify-center rounded-[10px] border border-[var(--k-petrol)] bg-white px-4 text-sm font-semibold text-[var(--k-petrol)] hover:bg-[var(--k-paper)] max-sm:w-full"
        >
          Langsung buat tiket
        </button>
      </div>
      <AssistantChat
        className="max-h-[420px]"
        conversationId={conversationId}
        onConversation={setConversationId}
        onUpdate={setConv}
        onBusy={setAnswering}
        onOfferTicket={(c) => continueToForm(c.id)}
      />
      {answered && (
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-4 py-3">
            <button
              type="button"
              disabled={busy}
              onClick={solved}
              className="min-h-11 rounded-[10px] border border-teal-300 bg-white px-4 text-sm font-semibold text-teal-700 hover:bg-teal-50"
            >
              Masalah selesai
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => continueToForm(conversationId)}
              className="min-h-11 rounded-[10px] bg-teal-600 px-4 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
            >
              {busy ? "Menyiapkan formulir…" : "Belum terjawab, lanjut buat tiket"}
            </button>
      </div>
      )}
    </div>
  );
}
