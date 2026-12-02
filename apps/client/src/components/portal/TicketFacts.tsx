import React from "react";
import type { TicketFact } from "@/lib/ticket-facts";

/** Baris ringkasan di bawah nomor tiket: hanya fakta, tanpa warna status. */
export function TicketFacts({ facts }: { facts: TicketFact[] }) {
  if (facts.length === 0) return null;

  return (
    <p className="mt-1 text-xs text-slate-500">
      {facts.map((f, i) => (
        <React.Fragment key={f.label}>
          {i > 0 && " · "}
          {f.label}
          {f.value && (
            <>
              {" "}
              <span className="font-semibold text-slate-700">{f.value}</span>
            </>
          )}
          {f.by && (
            <>
              {" oleh "}
              <span className="font-semibold text-slate-700">{f.by}</span>
            </>
          )}
        </React.Fragment>
      ))}
    </p>
  );
}
