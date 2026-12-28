import React from "react";
import type { CommentTab } from "@/lib/comment-tabs";
import { cn } from "@/lib/utils";

/** Tab percakapan untuk staf: balasan ke customer vs catatan internal (warna kuning). */
export function ConversationTabs({
  tab,
  onChange,
  internalCount,
}: {
  tab: CommentTab;
  onChange: (t: CommentTab) => void;
  internalCount: number;
}) {
  const base = "min-h-11 border-b-2 px-3 py-2 text-sm font-medium transition-colors";
  return (
    <div role="tablist" className="flex gap-1 border-b border-slate-200">
      <button
        type="button"
        role="tab"
        aria-selected={tab === "public"}
        onClick={() => onChange("public")}
        className={cn(base, tab === "public" ? "border-teal-500 text-teal-700" : "border-transparent text-slate-500 hover:text-slate-700")}
      >
        Percakapan dengan customer
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={tab === "internal"}
        onClick={() => onChange("internal")}
        className={cn(base, tab === "internal" ? "border-amber-400 text-amber-700" : "border-transparent text-slate-500 hover:text-slate-700")}
      >
        Catatan internal ({internalCount})
      </button>
    </div>
  );
}
