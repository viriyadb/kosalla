"use client";

import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import ConversationTranscript from "@/components/assistant/ConversationTranscript";
import { getTicketAssistantConversation, type MessageRow } from "@/lib/assistant";

/**
 * Catatan "Sebelum tiket dibuat" di detail tiket (G4 §4.2): percakapan customer
 * dengan Asisten yang berujung tiket ini. Khusus staf; tidak tampil bila tidak ada.
 */
export default function PreTicketConversation({ ticketId }: { ticketId: number }) {
  const [messages, setMessages] = useState<MessageRow[] | null>(null);

  useEffect(() => {
    let alive = true;
    getTicketAssistantConversation(ticketId)
      .then((r) => alive && setMessages(r.conversation?.messages ?? null))
      .catch(() => alive && setMessages(null));
    return () => {
      alive = false;
    };
  }, [ticketId]);

  if (!messages || messages.length === 0) return null;

  return (
    <div className="overflow-hidden rounded-2xl border border-teal-200 bg-white shadow-sm">
      <div className="flex items-center gap-3 border-b border-teal-100 bg-teal-50 px-5 py-4">
        <div className="flex size-8 items-center justify-center rounded-lg bg-teal-100 text-teal-700">
          <Sparkles className="size-4" />
        </div>
        <div>
          <h3 className="text-xs font-bold uppercase tracking-widest text-slate-600">Sebelum tiket dibuat</h3>
          <p className="mt-0.5 text-xs text-slate-500">Percakapan customer dengan Asisten AI. Hanya terlihat staf.</p>
        </div>
      </div>
      <div className="max-h-[420px] overflow-y-auto p-5">
        <ConversationTranscript messages={messages} />
      </div>
    </div>
  );
}
