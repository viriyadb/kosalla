"use client";

import { useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { cn } from "@/lib/utils";
import SimpleMarkdown from "@/components/assistant/SimpleMarkdown";
import SalaAvatar from "@/components/assistant/SalaAvatar";
import {
  getConversation,
  getSuggestions,
  sendFeedback,
  sendMessage,
  sourcesText,
  startConversation,
  type ConvRow,
} from "@/lib/assistant";

type Props = {
  /** null = belum ada percakapan; dibuat saat pertanyaan pertama dikirim. */
  conversationId: number | null;
  /** id percakapan baru, atau null bila percakapan lama sudah tidak ada. */
  onConversation(id: number | null): void;
  onOfferTicket?(c: ConvRow): void;
  onUpdate?(c: ConvRow): void;
  /** true selama Sala menyiapkan jawaban (untuk wajah berpikir di kepala panel). */
  onBusy?(busy: boolean): void;
  /** Pertanyaan dari luar chat (beranda), langsung dikirim lalu dilaporkan lewat onQuestionTaken. */
  question?: string | null;
  onQuestionTaken?(): void;
  footer?: React.ReactNode;
  className?: string;
};

/**
 * Inti percakapan Sala, Asisten AI Kosalla (G4 fitur 23), dipakai floating chat dan
 * kotak di halaman Buat tiket. Galat server (503/429/403) tampil sebagai catatan abu-abu;
 * input tetap aktif supaya customer bisa mencoba lagi.
 */
export default function AssistantChat({ conversationId, onConversation, onOfferTicket, onUpdate, onBusy, question, onQuestionTaken, footer, className }: Props) {
  const [conv, setConv] = useState<ConvRow | null>(null);
  const [text, setText] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [examples, setExamples] = useState<string[]>([]);
  // Muatan awal yang terlambat tidak boleh menimpa jawaban yang lebih baru.
  const sent = useRef(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    onBusy?.(pending !== null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);

  function update(c: ConvRow) {
    setConv(c);
    onUpdate?.(c);
  }

  useEffect(() => {
    if (!conversationId || conv?.id === conversationId) return;
    let alive = true;
    getConversation(conversationId)
      .then((c) => alive && !sent.current && update(c))
      .catch((e: { status?: number }) => {
        if (alive && e?.status === 404) onConversation(null);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  useEffect(() => {
    // Contoh pertanyaan hanya untuk chat baru (belum ada percakapan).
    if (conversationId) return;
    let alive = true;
    getSuggestions().then((list) => alive && setExamples(list));
    return () => {
      alive = false;
    };
  }, [conversationId]);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "end" });
  }, [conv, pending, note]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    await ask(text.trim());
  }

  async function ask(question: string) {
    if (!question || pending) return;
    setNote(null);
    setPending(question);
    setText("");
    try {
      let id = conv?.id ?? conversationId;
      if (!id) {
        const started = await startConversation();
        id = started.id;
        setConv(started);
        onConversation(id);
      }
      const answered = await sendMessage(id, question);
      sent.current = true;
      update(answered);
    } catch (err) {
      setNote((err as Error).message || "Sala sedang tidak tersedia, coba lagi nanti.");
      // Tulisan customer jangan sampai hilang; bisa dikirim ulang.
      setText((t) => t || question);
      if (conv?.id || conversationId) {
        getConversation((conv?.id ?? conversationId) as number).then(update).catch(() => {});
      }
    } finally {
      setPending(null);
    }
  }

  async function giveFeedback(messageId: number, answered: boolean) {
    try {
      update(await sendFeedback(messageId, answered));
    } catch (err) {
      setNote((err as Error).message);
    }
  }

  const taken = useRef<string | null>(null);
  useEffect(() => {
    if (!question) {
      taken.current = null;
      return;
    }
    if (taken.current === question) return;
    taken.current = question;
    onQuestionTaken?.();
    // Sala masih menjawab yang sebelumnya: taruh di kotak tulis supaya tidak hilang.
    if (pending) setText(question);
    else void ask(question);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question]);

  const messages = conv?.messages ?? [];

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <div className="@container/chat min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {messages.length === 0 && !pending && (
          <div className="space-y-2">
            <p className="text-sm text-slate-500">
              Tanyakan masalah Anda. Sala menjawab dari Pengetahuan dan dokumen produk Anda.
            </p>
            {examples.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-slate-500">Contoh pertanyaan:</p>
                {examples.map((q) => (
                  <button
                    key={q}
                    type="button"
                    className="block w-full rounded-lg border border-teal-200 bg-teal-50/50 px-3 py-1.5 text-left text-xs text-teal-800 hover:bg-teal-50"
                    onClick={() => ask(q)}
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={cn("flex flex-col", m.role === "user" ? "items-end" : "items-start")}>
            {m.role === "user" ? (
              <span className="mb-0.5 text-[11px] font-semibold text-slate-500">Anda</span>
            ) : (
              <span className="mb-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                <SalaAvatar size={14} />
                Sala
              </span>
            )}
            <div
              className={cn(
                "max-w-[85%] rounded-2xl px-3 py-2 text-sm",
                m.role === "user" ? "whitespace-pre-wrap bg-teal-600 text-white" : "bg-slate-100 text-slate-800"
              )}
            >
              {m.role === "assistant" ? <SimpleMarkdown text={m.content} /> : m.content}
            </div>
            {m.role === "assistant" && m.sources.length > 0 && (
              <span className="mt-1 text-xs text-slate-500">Sumber: {sourcesText(m.sources, 3)}</span>
            )}
            {/* Penilaian hanya untuk jawaban sungguhan: bukan sapaan, penolakan, atau "belum terjawab". */}
            {m.role === "assistant" && !m.blocked && !m.unanswered && m.sources.length > 0 && m.feedback === null && (
              <div className="mt-1.5 flex gap-1.5">
                <button
                  type="button"
                  className="rounded-full border border-teal-300 px-2.5 py-0.5 text-xs text-teal-700 hover:bg-teal-50"
                  onClick={() => giveFeedback(m.id, true)}
                >
                  Terjawab, terima kasih
                </button>
                <button
                  type="button"
                  className="rounded-full border border-slate-300 px-2.5 py-0.5 text-xs text-slate-600 hover:bg-slate-50"
                  onClick={() => giveFeedback(m.id, false)}
                >
                  Belum terjawab
                </button>
              </div>
            )}
          </div>
        ))}
        {pending && (
          <>
            <div className="flex flex-col items-end">
              <span className="mb-0.5 text-[11px] font-semibold text-slate-500">Anda</span>
              <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl bg-teal-600 px-3 py-2 text-sm text-white">{pending}</div>
            </div>
            <p className="inline-flex items-center gap-2 text-xs italic text-slate-500">
              <SalaAvatar size={22} thinking />
              Sala sedang menyiapkan jawaban…
            </p>
          </>
        )}
        {note && <p className="rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-600">{note}</p>}
        {conv?.offer_ticket && onOfferTicket && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            <p>Belum menemukan jawabannya? Engineer Viriya bisa membantu lewat tiket.</p>
            <button
              type="button"
              className="mt-2 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
              onClick={() => onOfferTicket(conv)}
            >
              Buat tiket
            </button>
          </div>
        )}
        <div ref={endRef} />
      </div>
      <form onSubmit={submit} className="flex items-end gap-2 border-t border-slate-200 p-2">
        <textarea
          aria-label="Pertanyaan untuk Sala"
          rows={2}
          maxLength={2000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          placeholder="Tulis pertanyaan…"
          className="min-h-[40px] flex-1 resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
        />
        <button
          type="submit"
          aria-label="Kirim"
          disabled={!!pending || !text.trim()}
          className="inline-flex size-10 items-center justify-center rounded-lg bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-50"
        >
          <Send className="size-4" />
        </button>
      </form>
      {footer}
    </div>
  );
}
