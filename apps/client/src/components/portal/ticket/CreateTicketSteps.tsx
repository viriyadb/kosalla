import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

const STEPS = ["Tanya Sala dulu", "Isi formulir", "Engineer menangani"];

/** Penanda langkah halaman Buat tiket (SPEC 2026-12-18 §6.6); `active` 1-based. */
export default function CreateTicketSteps({ active }: { active: 1 | 2 | 3 }) {
  return (
    <ol aria-label="Langkah buat tiket" className="mt-5 flex flex-wrap gap-x-6 gap-y-2">
      {STEPS.map((label, i) => {
        const n = i + 1;
        const done = n < active;
        const now = n === active;
        return (
          <li key={label} aria-current={now ? "step" : undefined} className="flex items-center gap-2 text-sm">
            <span
              aria-hidden
              className={cn(
                "flex size-6 items-center justify-center rounded-full border-2 text-xs font-bold tabular-nums",
                done && "border-[var(--k-petrol)] bg-[var(--k-petrol)] text-white",
                now && "border-[var(--k-petrol)] bg-[var(--k-petrol-2)] text-[var(--k-petrol)]",
                !done && !now && "border-[var(--k-line)] text-[var(--k-muted)]",
              )}
            >
              {done ? <Check className="size-3.5" /> : n}
            </span>
            <span className={cn("font-semibold", now ? "text-[var(--k-ink)]" : "text-[var(--k-muted)]")}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}
