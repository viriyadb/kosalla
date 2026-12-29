"use client";

import { cn } from "@/lib/utils";
import SimpleMarkdown from "@/components/assistant/SimpleMarkdown";
import { chatTime, sourcesText, type MessageRow } from "@/lib/assistant";

/** Isi percakapan Asisten untuk staf (hanya baca): label, sumber, penanda, umpan balik. */
export default function ConversationTranscript({ messages }: { messages: MessageRow[] }) {
  return (
    <div className="@container/chat space-y-3">
      {messages.map((m) => (
        <div key={m.id} className={cn("flex flex-col", m.role === "user" ? "items-start" : "items-end")}>
          <span className="mb-0.5 text-[11px] font-semibold text-slate-500">{m.role === "user" ? "Customer" : "Sala"}
            {m.created_at && <span className="ml-1.5 font-normal tabular-nums">{chatTime(m.created_at)}</span>}
          </span>
          <div
            className={cn(
              "max-w-[85%] rounded-2xl px-3 py-2 text-sm",
              m.role === "user" ? "whitespace-pre-wrap border border-[var(--k-line)] bg-white text-slate-800" : "bg-teal-100 text-teal-900"
            )}
          >
            {m.role === "assistant" ? <SimpleMarkdown text={m.content} /> : m.content}
          </div>
          {m.sources.length > 0 && <span className="mt-1 text-xs text-slate-500">Sumber: {sourcesText(m.sources)}</span>}
          <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
            {m.unanswered && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-700">Belum terjawab (AI)</span>}
            {m.blocked && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">Ditolak penyaring</span>}
            {m.other_product && <span className="rounded-full bg-orange-50 px-2 py-0.5 text-orange-700">Ditolak: produk lain</span>}
            {m.feedback && (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">
                Umpan balik: {m.feedback === "terjawab" ? "Terjawab" : "Belum terjawab"}
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
